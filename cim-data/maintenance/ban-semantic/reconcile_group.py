"""Read-only qualification of one department's existing individual/group BAN bundles.
No arbitrary duplicate selection, no silent identity replacement, no public writes.
"""
import collections,csv,gzip,json,math,re,tempfile,functools
from pathlib import Path
from reconcile import FIELDS,REQUIRED,digest,extract,load_pci as load_pci_geometry,reverse

@functools.lru_cache(maxsize=8)
def reference_index(runtime,dep):
 p=runtime/'pci-reference-index/index.json'
 if not p.exists():return None
 m=json.loads(p.read_bytes());assert m['schema']=='cim-pci-reference-catalogue-1'
 if dep not in m['departments']:return None
 a=m['departments'][dep];assert a['file']==dep+'.json.gz'
 b=(p.parent/a['file']).read_bytes();assert digest(b)==a['sha256'] and len(b)==a['bytes']
 x=json.loads(gzip.decompress(b));assert x['schema']=='cim-pci-reference-index-1' and x['department']==dep and x['edition']==a['edition'] and x['source_sha256']==a['source_sha256']
 sets={};total=0
 for c,ids in x['codes'].items():
  assert c.startswith(dep) and re.fullmatch(r'\d{5}',c) and all(re.fullmatch(c+r'\d{3}[A-Z0-9]{2}\d{4}',i) for i in ids)
  sets[c]=set(ids);assert len(sets[c])==len(ids);total+=len(ids)
 assert len(sets)==a['codes'] and total==a['ids'];return a,sets

def load_pci(runtime,c):
 dep=c[:3] if c.startswith('97') else c[:2];r=reference_index(runtime,dep)
 if r and c in r[1]:return r[1][c]
 return load_pci_geometry(runtime,c)

def load_scope(root,dep):
 runtime=root/'runtime';catalog=json.loads((runtime/'ban-bundles/catalog.json').read_text());assert catalog['schema']=='cim-ban-bundles-1'
 codes=sorted(c for c in catalog['territoires'] if c.startswith(dep));assert codes and all(re.fullmatch(r'(?:[0-9]{5}|2[AB][0-9]{3})',c) for c in codes)
 old={};docs={};files={catalog['territoires'][c].get('file',c+'.json.gz') for c in codes}
 for f in sorted(files):
  assert re.fullmatch(r'(?:[0-9A-Z]{5}|group-[0-9A-Z]{2,3}-[0-9]{2})\.json\.gz',f)
  b=(runtime/'ban-bundles'/f).read_bytes();d=json.loads(gzip.decompress(b));assert d['fields']==FIELDS;docs[f]=(b,d)
  members=d['bundles'] if d['schema']=='cim-ban-group-1' else {d['code']:d};assert d['schema'] in ('cim-ban-bundle-1','cim-ban-group-1')
  expected={c for c in codes if catalog['territoires'][c].get('file',c+'.json.gz')==f};assert set(members)==expected
  for c,m in members.items():
   meta=catalog['territoires'][c];assert c==m['code'] and digest(b)==meta.get('sha256',meta.get('file_sha256'))
   flat={r[0]:(k,r) for k,v in m['streets'].items() for r in v};assert len(flat)==sum(map(len,m['streets'].values()))==meta['adresses']
   assert reverse(m['streets'])=={k:sorted(v) for k,v in m['byParcel'].items()};old[c]=(m,flat)
 assert set(old)==set(codes);return codes,old,docs,catalog

# Only fields actually represented in the bundle can create a material conflict.
PROJECTION=('id','code_insee','numero','rep','nom_voie','code_postal','nom_commune','lon','lat','cad_parcelles')
def projected(r):
 return (r['id'],r['code_insee'],r['numero'].strip(),r['rep'].strip(),r['nom_voie'],r['code_postal'],r['nom_commune'],float(r['lon']),float(r['lat']),tuple(sorted(set(filter(None,r['cad_parcelles'].split('|'))))))
def deduplicate(raw,out,old):
 counts=collections.Counter();dupes=collections.defaultdict(list);audit=collections.defaultdict(collections.Counter);blocked=collections.defaultdict(collections.Counter);fields=collections.defaultdict(collections.Counter);needs_pci=set()
 def reader():return gzip.open(raw,'rt',encoding='utf-8-sig',newline='')
 with reader() as f:
  rd=csv.DictReader(f,delimiter=';');assert REQUIRED.issubset(rd.fieldnames or [])
  for r in rd:
   c=r['code_insee'];i=r['id']
   if c not in old:continue
   audit[c]['source_rows']+=1
   if not i:blocked[c]['SOURCE_ID_ABSENT']+=1;continue
   counts[c,i]+=1
   if any(re.fullmatch(c+r'\d{3}[A-Z0-9]{2}\d{4}',x) for x in r['cad_parcelles'].split('|')):needs_pci.add(c)
 for c,i in counts:audit[c]['source_unique_ids']+=1
 with reader() as f,gzip.open(out,'wt',encoding='utf-8',newline='') as g:
  rd=csv.DictReader(f,delimiter=';');w=csv.DictWriter(g,fieldnames=rd.fieldnames,delimiter=';');w.writeheader()
  for r in rd:
   c=r['code_insee'];i=r['id']
   if c not in old or not i:continue
   if counts[c,i]==1:w.writerow(r)
   else:dupes[c,i].append(r)
  for (c,i),rs in sorted(dupes.items()):
   full={tuple(sorted(r.items())):r for r in rs};audit[c]['duplicate_identical']+=len(rs)-len(full)
   groups=collections.defaultdict(list)
   for r in full.values():groups[projected(r)].append(r)
   audit[c]['duplicate_metadata_only']+=len(full)-len(groups)
   if len(groups)==1:w.writerow(next(iter(groups.values()))[0]);continue
   variants=list(groups);diff=[PROJECTION[k] for k in range(len(PROJECTION)) if len({v[k] for v in variants})>1];fields[c].update(diff)
   # Historical exact position can only disambiguate a pure coordinate conflict.
   if set(diff).issubset({'lon','lat'}) and i in old[c][1]:
    row=old[c][1][i][1];xy=(row[5],row[6]);selected=[v for v in variants if (v[7],v[8])==xy]
    if len(selected)==1:w.writerow(groups[selected[0]][0]);audit[c]['duplicate_position_preserved']+=len(groups)-1;continue
   blocked[c]['SOURCE_DUPLICATE_CONFLICT']+=1
 return audit,blocked,fields,needs_pci

def ban_id(id,c):return isinstance(id,str) and bool(re.fullmatch(c+r'_[A-Za-z0-9]{4,6}_[0-9]{5}(?:_[A-Za-z0-9]+)?',id)) and len(id)<=64

def alias_update(c,before,after,existing):
 old_by=collections.defaultdict(list);new_by=collections.defaultdict(list)
 for i in before.keys()-after.keys():old_by[(before[i][0],*before[i][1][1:])].append(i)
 for i in after.keys()-before.keys():new_by[(after[i][0],*after[i][1][1:])].append(i)
 exact={}
 for sig in old_by.keys()&new_by.keys():
  if len(old_by[sig])==len(new_by[sig])==1:
   a,b=old_by[sig][0],new_by[sig][0]
   if ban_id(a,c) and ban_id(b,c):exact[a]=b
 result={}
 for a,b in existing.items():
  assert ban_id(a,c) and ban_id(b,c) and a not in before and b in before
  assert a not in after,'Identifiant historique redevenu actif : arbitrage nécessaire'
  if b in after:
   # If a stable target moved to a different street/number, avoid replaying an obsolete link.
   assert before[b][0]==after[b][0] and before[b][1][1]==after[b][1][1],f'Alias historique dont l’adresse a changé : {c}'
   result[a]=b
  else:
   assert b in exact,f'Alias historique sans remplaçant exact : {c}'
   result[a]=exact[b]
 for a,b in exact.items():assert a not in result;result[a]=b
 assert set(result).isdisjoint(after) and set(result.values()).issubset(after)
 return dict(sorted(result.items())),len(exact)

def safe_proposal(c,before,after,existing):
 """Automatic artifacts may add verified links and exact new addresses, never silently move/delete an existing address.
 Exact ID-only replacements preserve historic links via aliases. Other source changes remain evidence for review.
 """
 aliases,n_alias=alias_update(c,before,after,existing)
 remap={a:b for a,b in aliases.items() if a in before and a not in after}
 safe=dict(before);held=collections.Counter();old_labels={(k,*r[1:5]) for k,r in before.values()}
 for i in before.keys()&after.keys():
  k,u=before[i];l,v=after[i];old_links=set(filter(None,u[7].split('|')));new_links=set(filter(None,v[7].split('|')))
  if k!=l or u[:7]!=v[:7]:held['field_changes']+=1;held['coordinate_changes']+=int(u[5:7]!=v[5:7]);held['new_links_on_held_fields']+=len(new_links-old_links);continue
  if not old_links.issubset(new_links):held['link_removals']+=1;continue
  safe[i]=after[i]
 for i in before.keys()-after.keys():
  if i in remap:del safe[i]
  else:held['unmatched_removals']+=1
 for i in after.keys()-before.keys():
  k,r=after[i]
  if i in remap.values() or (k,*r[1:5]) not in old_labels:safe[i]=after[i]
  else:held['new_ids_same_label']+=1
 assert set(aliases).isdisjoint(safe) and set(aliases.values()).issubset(safe)
 return safe,aliases,n_alias,held

def qualify(root,raw,out,dep):
 runtime=root/'runtime';codes,old,docs,catalog=load_scope(root,dep)
 with tempfile.TemporaryDirectory() as td:
  f=Path(td)/'source-dedup.gz';dupes,blocked,fields,needs=deduplicate(raw,f,old);pci={}
  for c in sorted(needs-set(blocked)):
   try:pci[c]=load_pci(runtime,c)
   except (AssertionError,FileNotFoundError,KeyError,ValueError):blocked[c]['PCI_UNVERIFIED']+=1
  eligible=[c for c in codes if c not in blocked];new,stats=extract(f,eligible,lambda c:pci[c])
 proof={};changed=set()
 for c in codes:
  m,a=old[c];b=new.get(c,{})
  if c in blocked:
   proof[c]={**dupes[c],'old_addresses':len(a),'new_addresses':len(a),'preserved':True,'status':'BLOCKED_SOURCE_OR_PCI','reasons':dict(blocked[c]),'conflicting_fields':dict(fields[c])};continue
  if not b:
   proof[c]={**dupes[c],'old_addresses':len(a),'new_addresses':len(a),'preserved':True,'status':'BLOCKED_EMPTY_SOURCE'};continue
  removed=set(a)-set(b);added=set(b)-set(a);common=set(a)&set(b);diff={i for i in common if a[i]!=b[i]}
  if len(removed)>max(10,len(a)*.025):
   proof[c]={**dupes[c],'old_addresses':len(a),'new_addresses':len(a),'source_candidate_addresses':len(b),'preserved':True,'status':'BLOCKED_MASS_REMOVAL','source_removed':len(removed)};continue
  try:proposed,aliases,n_alias,held=safe_proposal(c,a,b,m.get('aliases',{}))
  except AssertionError:
   proof[c]={**dupes[c],'old_addresses':len(a),'new_addresses':len(a),'source_candidate_addresses':len(b),'preserved':True,'status':'BLOCKED_ALIAS_CONTINUITY'};continue
  b=proposed;removed=set(a)-set(b);added=set(b)-set(a);common=set(a)&set(b);diff={i for i in common if a[i]!=b[i]};old_streets=set(m['streets']);new_streets={k for k,_ in b.values()}
  q={**stats[c],**dupes[c],'conflicting_fields':dict(fields[c]),'held_source_changes':dict(held),'coordinate_changes':sum(a[i][1][5:7]!=b[i][1][5:7] for i in common),'label_changes':sum(a[i][0]!=b[i][0] or a[i][1][:5]!=b[i][1][:5] for i in common),'old_addresses':len(a),'new_addresses':len(b),'added':len(added),'removed':len(removed),'changed':len(diff),'new_aliases':n_alias,'total_aliases':len(aliases),'new_streets':len(new_streets-old_streets),'removed_streets':len(old_streets-new_streets)}
  if not (removed or added or diff):q['status']='HELD_SOURCE_CHANGE' if any(held.values()) else 'SEMANTICALLY_IDENTICAL';proof[c]=q;continue
  # Rebuild only affected member, preserve stable ordering and all unrelated members.
  streets=collections.defaultdict(list);used=set()
  for k,rs in m['streets'].items():
   for r in rs:
    i=r[0]
    if i in b and b[i][0]==k:streets[k].append(b[i][1]);used.add(i)
  for i in sorted(b.keys()-used):k,r=b[i];streets[k].append(r)
  assert {r[0]:(k,r) for k,rs in streets.items() for r in rs}==b
  m['streets']=dict(streets);m['byParcel']=reverse(streets)
  if aliases:m['aliases']=aliases
  q['status']='CANDIDATE_REQUIRES_INDEX_AND_QA';proof[c]=q;changed.add(c)
 outputs={};out.mkdir(parents=True,exist_ok=True)
 for f,(b,d) in docs.items():
  cs=set(d['bundles']) if d['schema']=='cim-ban-group-1' else {d['code']}
  if not cs&changed:continue
  data=gzip.compress(json.dumps(d,ensure_ascii=False,separators=(',',':')).encode(),mtime=0);(out/f).write_bytes(data);outputs[f]={'sha256':digest(data),'old_sha256':digest(b),'changed_members':sorted(cs&changed),'preserved_members':sorted(cs-changed)}
 result={'department':dep,'scope':len(codes),'source_sha256':digest(raw.read_bytes()),'proof':proof,'candidate_files':outputs,'publication':False,'requires_catalogue_and_indexes':bool(outputs)}
 (out/'BAN_GROUP_PROOF.json').write_text(json.dumps(result,ensure_ascii=False,indent=2));return result
