"""Read-only qualification of historical BAN per-street format in department 13.
Produces aggregate proof, never rewrites data, never emits individual addresses.
"""
import collections,csv,gzip,hashlib,json,re,unicodedata
from pathlib import Path

def slug(s):return re.sub(r'[^a-z0-9]+','-',unicodedata.normalize('NFKD',s).encode('ascii','ignore').decode().lower()).strip('-')
def sig(road,num,name,cp,city,lon,lat):return (road,num,name,cp,city,float(lon),float(lat))
def valid_id(c,p):return bool(re.fullmatch(c+r'\d{3}[A-Z0-9]{2}\d{4}',p))
def links(s):return set(filter(None,s.split('|')))
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def load_pci(rt,c):
 p=rt/'cadastre'/c/'index.json'
 if not p.exists():p=p.with_name('_index.json')
 if not p.exists():return None
 d=json.loads(p.read_bytes());assert d['family']=='cadastre' and d['code']==c;ids=set()
 for s in d['shards']:
  f=s['file'];assert re.fullmatch(r'part-[A-Za-z0-9-]+\.json\.gz',f)
  j=json.loads(gzip.decompress((p.parent/f).read_bytes()));assert j['code']==c and len(j['rows'])==s['count'];i=j['fields'].index('idu');ids.update(r[i] for r in j['rows'])
 assert len(ids)==d['rows'];return ids

def qualification(root,raw,out):
 rt=root/'runtime';p=rt/'territory-index.json';index=json.loads(p.read_bytes());assert index['source']=='BAN_STREETS';assert index['fields']==['code','commune','voie','adresses']
 bycode=collections.defaultdict(list);seen=set()
 for c,city,road,count in index['rows']:
  assert re.fullmatch(r'13\d{3}',c) and re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*',road) and isinstance(count,int) and count>=0;assert (c,road) not in seen;seen.add((c,road));bycode[c].append((road,count))
 new=collections.defaultdict(lambda: collections.defaultdict(list));new_ids=collections.defaultdict(collections.Counter);source_other=collections.Counter();
 with gzip.open(raw,'rt',encoding='utf-8-sig',newline='') as f:
  for r in csv.DictReader(f,delimiter=';'):
   c=r['code_insee']
   if c not in bycode:source_other[c]+=1;continue
   num=r['numero'].strip()+(' '+r['rep'].strip() if r['rep'].strip() else '');k=sig(slug(r['nom_voie']),num,r['nom_voie'],r['code_postal'],r['nom_commune'],r['lon'],r['lat']);i=r['id'];assert i
   new[c][k].append((i,links(r['cad_parcelles'])));new_ids[c][i]+=1
 q={}
 for c,streets in sorted(bycode.items()):
  old=collections.defaultdict(list);idhist=collections.Counter();street_hashes={};schema_errors=0;index_count_mismatches=0;index_count_delta=0;index_expected_rows=0;missing_streets=0
  for road,count in streets:
   index_expected_rows+=count;file=rt/'ban'/c/(road+'.json')
   if not file.exists():missing_streets+=1;continue
   b=file.read_bytes();j=json.loads(b);street_hashes[road]=hashlib.sha256(b).hexdigest();ix={k:i for i,k in enumerate(j['fields'])};idkey='id_source_ban' if 'id_source_ban' in ix else 'id_ban_adresse'
   if not set(('numero','nom_voie','code_postal','nom_commune','lon','lat')).issubset(ix):schema_errors+=1;continue
   if len(j['rows'])!=count:index_count_mismatches+=1;index_count_delta+=len(j['rows'])-count
   for row in j['rows']:
    val=lambda f:row[ix[f]]
    k=sig(road,val('numero'),val('nom_voie'),val('code_postal'),val('nom_commune'),val('lon'),val('lat'));i=val(idkey) if idkey in ix else '';old[k].append((i,links(val('cad_parcelles') or '') if 'cad_parcelles' in ix else set()));idhist[i]+=1
  n=new[c];assert n,'Source départementale sans commune historique';a=collections.Counter({k:len(v) for k,v in old.items()});b=collections.Counter({k:len(v) for k,v in n.items()});same=sum((a&b).values());delta=collections.Counter()
  pci_error=None
  try:pci=load_pci(rt,c)
  except (AssertionError,KeyError,ValueError,FileNotFoundError) as e:pci=None;pci_error=type(e).__name__
  old_refs={p for rs in old.values() for _,ps in rs for p in ps};new_refs={p for rs in n.values() for _,ps in rs for p in ps};old_valid={p for p in old_refs if valid_id(c,p)};new_valid={p for p in new_refs if valid_id(c,p)}
  for k,os in old.items():
   ns=n.get(k,[])
   if len(os)==len(ns)==1:
    oi,op=os[0];ni,np=ns[0]
    if oi and oi!=ni:delta['exact_signature_changed_id']+=1
    if not oi:delta['exact_signature_old_id_absent']+=1
    if pci is not None:
     ov=op&pci;nv=np&pci
     delta['exact_signature_pci_preservable_links']+=len(ov-nv);delta['exact_signature_new_pci_links']+=len(nv-ov)
   elif ns:delta['ambiguous_exact_signature']+=1
  q[c]={'index_expected_rows':index_expected_rows,'index_count_mismatches':index_count_mismatches,'index_count_delta':index_count_delta,'schema_errors':schema_errors,'missing_streets':missing_streets,'old_rows':sum(a.values()),'new_rows':sum(b.values()),'exact_signature_matches':same,'old_unmatched':sum(a.values())-same,'new_unmatched':sum(b.values())-same,'old_id_absent':idhist[''],'source_duplicate_ids':sum(v-1 for v in new_ids[c].values() if v>1),'old_distinct_parcel_refs':len(old_refs),'source_distinct_parcel_refs':len(new_refs),'old_valid_syntax':len(old_valid),'source_valid_syntax':len(new_valid),'pci_available':pci is not None,'pci_error':pci_error,'pci_ids':len(pci) if pci is not None else None,'old_refs_verified_in_pci':len(old_refs&pci) if pci is not None else None,'source_refs_verified_in_pci':len(new_refs&pci) if pci is not None else None,**delta,'historical_street_digest':hashlib.sha256(json.dumps(street_hashes,sort_keys=True).encode()).hexdigest()}
 result={'source_sha256':digest(raw),'index_sha256':digest(p),'scope':len(bycode),'historical_streets':len(seen),'source_other_code_rows':dict(source_other),'proof':q,'publication':False,'warning':'No link inferred or replaced; exact historical signature plus PCI is candidate evidence only.'}
 out.mkdir(exist_ok=True,parents=True);(out/'BAN_LEGACY13_PROOF.json').write_text(json.dumps(result,ensure_ascii=False,indent=2));return result

if __name__=='__main__':
 import tempfile,sys,urllib.request
 root=Path(sys.argv[1]);out=Path(sys.argv[2]);source='https://adresse.data.gouv.fr/data/ban/adresses/latest/csv/adresses-13.csv.gz';maxb=32*1024*1024;headers={'User-Agent':'CIM-Data-Quality/1.0 (qualification BAN historique 13)','Accept-Encoding':'identity'}
 def meta(h):
  a=h.get('ETag');d=h.get('Last-Modified');n=int(h.get('Content-Length','0'));assert a and d and 0<n<=maxb;return a,d,n
 def head():
  with urllib.request.urlopen(urllib.request.Request(source,headers=headers,method='HEAD'),timeout=20) as r:return meta(r.headers)
 a=head()
 with tempfile.TemporaryDirectory() as td:
  raw=Path(td)/'source.csv.gz';size=0
  with urllib.request.urlopen(urllib.request.Request(source,headers=headers),timeout=45) as r:
   assert meta(r.headers)==a
   with raw.open('wb') as f:
    while True:
     b=r.read(128*1024)
     if not b:break
     size+=len(b);assert size<=maxb;f.write(b)
  assert size==a[2] and head()==a
  q=qualification(root,raw,out);q['source_metadata']={'etag':a[0],'last_modified':a[1],'bytes':a[2],'url':source};(out/'BAN_LEGACY13_PROOF.json').write_text(json.dumps(q,ensure_ascii=False,indent=2));print(json.dumps(q,ensure_ascii=False,indent=2))
