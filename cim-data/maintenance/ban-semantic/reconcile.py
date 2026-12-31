"""Semantic staging for existing BAN bundles. No publication or raw address exposure in report."""
import csv,gzip,hashlib,json,re,unicodedata,collections,os,sys,math
from pathlib import Path
CODES=('06004','06088','06029')
FIELDS=['id_source_ban','numero','nom_voie','code_postal','nom_commune','lon','lat','cad_parcelles']
REQUIRED={'id','numero','rep','nom_voie','code_postal','code_insee','nom_commune','lon','lat','cad_parcelles'}
def digest(b):return hashlib.sha256(b).hexdigest()
def slug(s):return re.sub(r'[^a-z0-9]+','-',unicodedata.normalize('NFKD',s).encode('ascii','ignore').decode().lower()).strip('-')
def reverse(streets):
 out=collections.defaultdict(list)
 for k,v in streets.items():
  for i,x in enumerate(v):
   for id in filter(None,x[7].split('|')):out[id].append([k,i])
 return {k:sorted(v) for k,v in out.items()}
def load_bundle(path,code):
 b=path.read_bytes();d=json.loads(gzip.decompress(b));assert d.get('schema')=='cim-ban-bundle-1' and d['code']==code and d['fields']==FIELDS
 rows={x[0]:(k,x) for k,v in d['streets'].items() for x in v};assert len(rows)==sum(map(len,d['streets'].values()))
 assert reverse(d['streets'])=={k:sorted(v) for k,v in d['byParcel'].items()}
 return b,d,rows
def load_pci(runtime,c):
 path=runtime/'cadastre'/c/'index.json'
 if not path.exists():path=runtime/'cadastre'/c/'_index.json'
 d=json.loads(path.read_text());assert d['family']=='cadastre' and d['code']==c
 result=set()
 for x in d['shards']:
  assert re.fullmatch(r'part-[A-Za-z0-9-]+\.json\.gz',x['file'])
  a=json.loads(gzip.decompress((path.parent/x['file']).read_bytes()));assert a['code']==c and len(a['rows'])==x['count']
  k=a['fields'].index('idu');result.update(row[k] for row in a['rows'])
 assert len(result)==d['rows']
 return result
def extract(raw,codes,pci_loader):
 rows={c:{} for c in codes};audit={c:collections.Counter() for c in codes};pci={}
 with gzip.open(raw,'rt',encoding='utf-8-sig',newline='') as f:
  rd=csv.DictReader(f,delimiter=';');assert REQUIRED.issubset(rd.fieldnames or [])
  for r in rd:
   c=r['code_insee']
   if c not in rows:continue
   id=r['id'];assert id and id not in rows[c]
   road=slug(r['nom_voie']);n=r['numero'].strip();rep=r['rep'].strip();assert road and n and r['nom_commune'] and re.fullmatch(r'\d{5}',r['code_postal'])
   lon,lat=float(r['lon']),float(r['lat']);assert math.isfinite(lon) and math.isfinite(lat) and -180<=lon<=180 and -90<=lat<=90
   links=[x for x in r['cad_parcelles'].split('|') if x]
   syntax={x for x in links if re.fullmatch(c+r'\d{3}[A-Z0-9]{2}\d{4}',x)}
   if syntax and c not in pci:pci[c]=pci_loader(c)
   good=sorted(syntax & pci[c]) if syntax else []
   audit[c]['raw_links']+=len(links);audit[c]['kept_links']+=len(good);audit[c]['rejected_links']+=len(links)-len(good)
   rows[c][id]=(road,[id,n+(' '+rep if rep else ''),r['nom_voie'],r['code_postal'],r['nom_commune'],lon,lat,'|'.join(good)])
 return rows,audit
def reconcile(raw,installed_root,out,codes=CODES):
 runtime=installed_root/'runtime';catalog=json.loads((runtime/'ban-bundles/catalog.json').read_text());assert catalog['schema']=='cim-ban-bundles-1'
 old={c:load_bundle(runtime/'ban-bundles'/(c+'.json.gz'),c) for c in codes}
 for c,(b,d,rows) in old.items():assert catalog['territoires'][c]['sha256']==digest(b) and catalog['territoires'][c]['adresses']==len(rows)
 new,stats=extract(raw,codes,lambda c:load_pci(runtime,c));proof={}
 for c in codes:
  b,d,rows=old[c];n=new[c];assert n,'Source sans adresse: '+c
  common=rows.keys()&n.keys();added=n.keys()-rows.keys();removed=rows.keys()-n.keys();changed={k for k in common if rows[k]!=n[k]}
  a={**stats[c],'old_addresses':len(rows),'new_addresses':len(n),'added':len(added),'removed':len(removed),'changed':len(changed),'unchanged':len(common)-len(changed),'installed_sha256':digest(b)}
  if len(removed)>max(10,len(rows)*.025):raise RuntimeError('Réduction massive à contrôler: '+c)
  if not (added or removed or changed):a.update(status='SEMANTICALLY_IDENTICAL',output_sha256=digest(b),published_bundle_unchanged=True,reverse_index_exact=True)
  else:
   # Preserve original ordering of stable rows; newly added or moved rows are appended deterministically.
   streets=collections.defaultdict(list);used=set()
   for k,v in d['streets'].items():
    for x in v:
     id=x[0]
     if id in n and n[id][0]==k:streets[k].append(n[id][1]);used.add(id)
   for id in sorted(n.keys()-used):k,r=n[id];streets[k].append(r)
   candidate={'schema':'cim-ban-bundle-1','code':c,'fields':FIELDS,'streets':dict(streets),'byParcel':reverse(streets)}
   flat={r[0]:(k,r) for k,rs in streets.items() for r in rs};assert flat==n
   data=gzip.compress(json.dumps(candidate,ensure_ascii=False,separators=(',',':'),sort_keys=True).encode(),mtime=0)
   (out/(c+'-candidate.json.gz')).write_bytes(data)
   a.update(status='CANDIDATE_REQUIRES_INDEX_AND_QA',output_sha256=digest(data),published_bundle_unchanged=False,new_streets=len(set(streets)-set(d['streets'])),removed_streets=len(set(d['streets'])-set(streets)))
  proof[c]=a
 return proof
if __name__=='__main__':
 root=Path(sys.argv[1]);raw=Path(sys.argv[2]);out=Path(sys.argv[3]);out.mkdir(parents=True,exist_ok=True)
 proof=reconcile(raw,root,out)
 doc={'scope':'06 pilot: Antibes / Cannes / Nice; single bundles only','source_sha256':digest(raw.read_bytes()),'proof':proof,'publication':False}
 (out/'BAN_SEMANTIC_PROOF.json').write_text(json.dumps(doc,ensure_ascii=False,indent=2))
 print(json.dumps(doc,ensure_ascii=False,indent=2))
