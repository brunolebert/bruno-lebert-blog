"""Independent check of every source address/parcel association and its label."""
import collections,csv,gzip,json,hashlib
import os
from pathlib import Path
p=Path(os.environ['CIM_PCI_CACHE']);out=p/'ban-parcel-reference';cat=json.load(open(out/'catalog.json'));src=p/'ban-13.csv.gz';idx=json.load(gzip.open(p/'13.json.gz'))
sha=lambda b:hashlib.sha256(b).hexdigest();assert cat['source_sha256']==sha(src.read_bytes()) and cat['pci_source_sha256']==idx['source_sha256'];expected={c:collections.defaultdict(set) for c in cat['territoires']}
with gzip.open(src,'rt',encoding='utf-8-sig',newline='') as f:
 for r in csv.DictReader(f,delimiter=';'):
  c=r['code_insee']
  if c not in expected:continue
  expected[c][r['id']].add((r['numero'].strip()+(' '+r['rep'].strip() if r['rep'].strip() else ''),r['rep'],r['nom_voie'],r['code_postal'],r['nom_commune'],r['lon'],r['lat'],r['cad_parcelles'],r['numero']))
count=collections.Counter();fixture=None
for c,m in cat['territoires'].items():
 b=(out/m['file']).read_bytes();assert sha(b)==m['sha256'] and len(b)==m['bytes'];d=json.loads(gzip.decompress(b));assert d['code']==c;sets=set(idx['codes'][c]);actual=collections.defaultdict(set)
 for q,ids in d['byParcel'].items():
  assert q in sets and len(ids)==len(set(ids))
  for i in ids:assert i in d['addresses'];actual[i].add(q)
 assert set(actual)==set(d['addresses'])
 for i,rows in expected[c].items():
  if len(rows)!=1:assert i not in actual;count['ambiguous']+=1;continue
  n,_,road,cp,city,lon,lat,raw,_=next(iter(rows));want=set(filter(None,raw.split('|')))&sets
  assert actual.get(i,set())==want
  if want:assert d['addresses'][i]==[i,n,road,cp,city];count['addresses']+=1;count['links']+=len(want)
  if want and c=='13047' and not fixture:fixture={'code':c,'idu':sorted(want)[0],'id':i,'address':f'{n} {road} {cp} {city}','lon':float(lon),'lat':float(lat)}
assert count['addresses']==72815 and count['links']==91164 and count['ambiguous']==266
result={'status':'PASS_OFFICIAL_BAN_PCI_EXACT','counts':dict(count),'fixture':fixture,'catalogue_sha256':sha((out/'catalog.json').read_bytes())};(p/'BAN-reference-verification.json').write_text(json.dumps(result,ensure_ascii=False,indent=2));print(json.dumps(result,ensure_ascii=False))
