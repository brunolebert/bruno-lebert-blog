"""Current BAN declared links, no historical street data replaced. Exact source IDU only."""
import collections,csv,gzip,json,hashlib
import os
from pathlib import Path
p=Path(os.environ['CIM_PCI_CACHE']);src=p/'ban-13.csv.gz';idx=json.loads(gzip.decompress((p/'13.json.gz').read_bytes()));sets={c:set(ids) for c,ids in idx['codes'].items()}
sha=lambda b:hashlib.sha256(b).hexdigest()
rawsha=sha(src.read_bytes());assert rawsha=='8abe247a1b616052805e12d7e6b7ced1d0410f2afa32b9aa480996b6ca4c8d8a'
source=collections.defaultdict(dict)
with gzip.open(src,'rt',encoding='utf-8-sig',newline='') as f:
 for r in csv.DictReader(f,delimiter=';'):
  c=r['code_insee']
  if c not in sets:continue
  i=r['id'];assert i
  key=tuple(r[k] for k in ('numero','rep','nom_voie','code_postal','nom_commune','lon','lat','cad_parcelles'))
  source[c].setdefault(i,set()).add(key)
out=p/'ban-parcel-reference';cat={'schema':'cim-ban-parcel-reference-catalogue-1','source':'https://adresse.data.gouv.fr/data/ban/adresses/latest/csv/adresses-13.csv.gz','source_sha256':rawsha,'pci_edition':idx['edition'],'pci_source_sha256':idx['source_sha256'],'license':'Licence Ouverte v2.0','nature':'Associations déclarées BAN vérifiées contre le PCI ; aucun changement des dossiers historiques de rue.','territoires':{}}
for c,rows in sorted(source.items()):
 addresses={};by=collections.defaultdict(list);ambiguities=0
 for i,variants in sorted(rows.items()):
  if len(variants)!=1:ambiguities+=1;continue
  n,rep,road,cp,city,lon,lat,raw=next(iter(variants));assert n and road and city and cp
  links=set(filter(None,raw.split('|')))&sets[c]
  if not links:continue
  line=[i,n.strip()+(' '+rep.strip() if rep.strip() else ''),road,cp,city]
  addresses[i]=line
  for q in sorted(links):by[q].append(i)
 data={'schema':'cim-ban-parcel-reference-1','code':c,'addresses':addresses,'byParcel':dict(sorted(by.items()))};b=gzip.compress(json.dumps(data,ensure_ascii=False,separators=(',',':')).encode(),mtime=0);name=c+'.json.gz';(out/name).write_bytes(b)
 cat['territoires'][c]={'file':name,'sha256':sha(b),'bytes':len(b),'addresses':len(addresses),'parcels':len(by),'links':sum(map(len,by.values())),'ambiguous_source_ids_excluded':ambiguities}
assert len(cat['territoires'])==65
cat['totals']={k:sum(v[k] for v in cat['territoires'].values()) for k in ('bytes','addresses','parcels','links','ambiguous_source_ids_excluded')};assert cat['totals']['addresses']==72815 and cat['totals']['links']==91164 and cat['totals']['ambiguous_source_ids_excluded']==266
(out/'catalog.json').write_text(json.dumps(cat,ensure_ascii=False,separators=(',',':')));print(cat['totals'])
