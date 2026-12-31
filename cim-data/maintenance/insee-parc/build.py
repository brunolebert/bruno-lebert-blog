"""Build only communal/municipal-arrondissement aggregate RP indicators, no individuals."""
import argparse,csv,io,zipfile,collections,gzip,hashlib,json,re
from decimal import Decimal
from pathlib import Path
KEYS={('POP','_T'):'pop',('DWELLINGS','_T'):'total',('DWELLINGS','DW_MAIN'):'main',('DWELLINGS','DW_SEC_DW_OCC'):'secondary',('DWELLINGS','DW_VAC'):'vacant'}
SOURCE='https://www.insee.fr/fr/statistiques/9003931'
FILE='https://www.insee.fr/fr/statistiques/fichier/9003931/DS_RP_SERIE_HISTORIQUE_2023_CSV_FR.zip'
LICENSE='Licence Ouverte 2.0'
CODE=re.compile(r'^(?:[0-9]{5}|2[AB][0-9]{3})$')
ARM={*(f'132{i:02d}' for i in range(1,17)),*(f'751{i:02d}' for i in range(1,21)),*(f'6938{i}' for i in range(1,10))}
def digest(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def jsonbytes(obj):return json.dumps(obj,ensure_ascii=False,sort_keys=True,separators=(',',':'),allow_nan=False).encode()
def build(source,cog,out,year=2023,previous=2017,edition='2026-10-13',expected=None,catalog=None,source_page=SOURCE,source_file=FILE,geography='2026-01-01'):
 if year-previous<6:raise ValueError('Comparaison trop courte pour les millésimes concernés')
 if expected and digest(source)!=expected:raise ValueError('Empreinte source inattendue')
 c=json.loads(Path(cog).read_text());codes={r['code'] for r in c};assert len(codes)==len(c) and len(codes)>34000
 values=collections.defaultdict(dict);names={};ignored=collections.Counter()
 with zipfile.ZipFile(source) as z:
  suffixes={x.split('_')[-1]:x for x in z.namelist()};assert set(suffixes)=={'metadata.csv','data.csv'};assert sum(x.file_size for x in z.infolist())<300_000_000 and z.testzip() is None
  with io.TextIOWrapper(z.open(suffixes['metadata.csv']),encoding='utf-8-sig') as f:
   for row in csv.DictReader(f,delimiter=';'):
    if row['COD_VAR']=='GEO' and row['GEO_OBJECT'] in ['COM','ARM']:
     k=(row['GEO_OBJECT'],row['COD_MOD']);assert k not in names and row['LIB_MOD'];names[k]=row['LIB_MOD']
  with io.TextIOWrapper(z.open(suffixes['data.csv']),encoding='utf-8-sig') as f:
   r=csv.DictReader(f,delimiter=';')
   assert set(r.fieldnames)==set(['GEO','GEO_OBJECT','FREQ','RP_MEASURE','OCS','OBS_STATUS','UNIT_MEASURE','TIME_PERIOD','OBS_VALUE']),r.fieldnames
   for x in r:
    g,c=x['GEO_OBJECT'],x['GEO'];y=x['TIME_PERIOD'];m=(x['RP_MEASURE'],x['OCS'])
    if g not in ['COM','ARM'] or y not in [str(year),str(previous)]:continue
    k=KEYS.get(m) if m!=('SUP','_T') else ('surface' if y==str(year) else None)
    if k is None:continue
    assert x['FREQ']=='A' and x['UNIT_MEASURE']==('KM2' if k=='surface' else 'NR') and CODE.fullmatch(c)
    if g=='COM' and c not in codes:ignored['historical_or_outside']+=1;continue
    if g=='ARM' and c not in ARM:raise ValueError('Arrondissement inattendu '+c)
    key=(g,c);slot=k if k=='surface' else k+'_'+y
    assert slot not in values[key],(key,slot)
    d=None if x['OBS_STATUS']!='A' or x['OBS_VALUE']=='' else Decimal(x['OBS_VALUE'])
    if d is not None:assert d.is_finite() and d>=0 and d<100_000_000 and d==d.quantize(Decimal('.00001'))
    values[key][slot]=d
 fields=[k+'_'+str(y) for y in [year,previous] for k in ['pop','total','main','secondary','vacant']]+['surface']
 groups=collections.defaultdict(dict);balance=Decimal(0);missing=0
 for (g,c),vals in sorted(values.items()):
  assert c not in groups[c[0]] and set(vals)==set(fields) and (g,c) in names,(g,c)
  for y in [year,previous]:
   v=[vals[k+'_'+str(y)] for k in ['total','main','secondary','vacant']]
   if all(x is not None for x in v):
    err=abs(v[0]-sum(v[1:]));balance=max(err,balance)
    assert err<=Decimal('.00004'),(g,c,y,v,err)
  missing+=sum(v is None for v in vals.values())
  groups[c[0]][c]=[names[g,c],g]+[None if vals[k] is None else int(vals[k]*100000) for k in fields]
 assert sum(x[1]=='ARM' for g in groups.values() for x in g.values())==45
 assert len(values)>34000
 dest=Path(out);dest.mkdir(parents=True,exist_ok=True)
 i={'schema':'cim-insee-parc-index-1','year':year,'previous':previous,'geography':geography,'published':edition,'source':source_page,'resource':source_file,'licence':LICENSE,'source_sha256':digest(source),'fields':fields,'scale':100000,'rows':len(values),'communes':sum(g=='COM' for g,_ in values),'arrondissements':45,'missing_cells':missing,'parts':{},'excluded_observations':dict(ignored)}
 if catalog is not None:
  products=[v for v in catalog['product'] if v['id']==f'DS_RP_SERIE_HISTORIQUE_{year}_CSV_FR'];assert len(products)==1;v=products[0];i.update({'source_file_modified':v['modified'],'catalog_modified':catalog['modified'],'catalog_id':catalog['identifier'],'catalog_uuid':catalog['uuid'],'catalog_resource':v['accessURL'],'catalog_product':{k:v[k] for k in ['id','accessURL','byteSize','modified','format','packageFormat']}})
 for k,rows in sorted(groups.items()):
  content=gzip.compress(jsonbytes({'schema':'cim-insee-parc-group-1','year':year,'rows':rows}),mtime=0);p=dest/(k+'.json.gz');p.write_bytes(content);i['parts'][k]={'count':len(rows),'bytes':len(content),'sha256':hashlib.sha256(content).hexdigest()}
 (dest/'index.json').write_bytes(jsonbytes(i))
 print(json.dumps({'rows':i['rows'],'communes':i['communes'],'arrondissements':45,'missing':missing,'outsides':dict(ignored),'max_balance_error':str(balance),'bytes':sum(x['bytes'] for x in i['parts'].values())},ensure_ascii=False))
 return i
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('source');p.add_argument('cog');p.add_argument('out');p.add_argument('--expected');p.add_argument('--catalog');a=p.parse_args();build(a.source,a.cog,a.out,expected=a.expected,catalog=json.loads(Path(a.catalog).read_text()) if a.catalog else None)
