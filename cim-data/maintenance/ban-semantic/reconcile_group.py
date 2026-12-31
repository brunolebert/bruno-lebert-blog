"""Read-only qualification of one department's existing individual/group BAN bundles.
No arbitrary duplicate selection, no silent identity replacement, no public writes.
"""
import collections,csv,gzip,json,math,re,tempfile
from pathlib import Path
from reconcile import FIELDS,REQUIRED,digest,extract,load_pci,reverse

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

def deduplicate(raw,out,old):
 counts=collections.Counter();dupes=collections.defaultdict(list);audit=collections.defaultdict(collections.Counter)
 def reader():return gzip.open(raw,'rt',encoding='utf-8-sig',newline='')
 with reader() as f:
  rd=csv.DictReader(f,delimiter=';');assert REQUIRED.issubset(rd.fieldnames or [])
  for r in rd:
   c=r['code_insee'];i=r['id']
   if c in old:assert i;counts[c,i]+=1
 with reader() as f,gzip.open(out,'wt',encoding='utf-8',newline='') as g:
  rd=csv.DictReader(f,delimiter=';');w=csv.DictWriter(g,fieldnames=rd.fieldnames,delimiter=';');w.writeheader()
  for r in rd:
   c=r['code_insee'];i=r['id']
   if c not in old:continue
   if counts[c,i]==1:w.writerow(r)
   else:dupes[c,i].append(r)
  for (c,i),rs in sorted(dupes.items()):
   unique=[dict(t) for t in {tuple(sorted(r.items())) for r in rs}];audit[c]['duplicate_identical']+=len(rs)-len(unique)
   if len(unique)==1:w.writerow(unique[0]);continue
   assert i in old[c][1],f'Identifiant ambigu sans référence installée : {c}'
   row=old[c][1][i][1];xy=(row[5],row[6]);selected=[r for r in unique if (float(r['lon']),float(r['lat']))==xy]
   assert len(selected)==1,f'Coordonnées ambiguës sans correspondance exacte : {c}'
   assert all(all(v[k]==selected[0][k] for k in v if k not in ('x','y','lon','lat')) for v in unique),f'Conflit non géométrique : {c}'
   w.writerow(selected[0]);audit[c]['duplicate_position_preserved']+=len(unique)-1
 return audit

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

def qualify(root,raw,out,dep):
 runtime=root/'runtime';codes,old,docs,catalog=load_scope(root,dep)
 with tempfile.TemporaryDirectory() as td:
  f=Path(td)/'source-dedup.gz';dupes=deduplicate(raw,f,old);new,stats=extract(f,codes,lambda c:load_pci(runtime,c))
 proof={};changed=set()
 for c in codes:
  m,a=old[c];b=new[c];assert b,f'Source vide : {c}'
  removed=set(a)-set(b);added=set(b)-set(a);common=set(a)&set(b);diff={i for i in common if a[i]!=b[i]};assert len(removed)<=max(10,len(a)*.025),f'Suppression importante : {c}'
  aliases,n_alias=alias_update(c,a,b,m.get('aliases',{}));old_streets=set(m['streets']);new_streets={k for k,_ in b.values()}
  q={**stats[c],**dupes[c],'old_addresses':len(a),'new_addresses':len(b),'added':len(added),'removed':len(removed),'changed':len(diff),'new_aliases':n_alias,'total_aliases':len(aliases),'new_streets':len(new_streets-old_streets),'removed_streets':len(old_streets-new_streets)}
  if not (removed or added or diff):q['status']='SEMANTICALLY_IDENTICAL';proof[c]=q;continue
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
