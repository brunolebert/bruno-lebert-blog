"""Rebuild ARCEP commune-only eligibility counts; never process address records."""
from pathlib import Path
import csv,collections,json,re,hashlib,sys,datetime
if len(sys.argv)!=3:raise SystemExit('Usage: build.py CSV_DIRECTORY OUTPUT_CIM_DATA')
src=Path(sys.argv[1]);out=Path(sys.argv[2])/'fibre-communes'
files=('commune.csv','commune_techno.csv','commune_debit.csv')
def read(name):
 p=src/name;result={}
 with p.open(encoding='utf-8-sig',newline='') as f:
  for row in csv.DictReader(f,delimiter=';'):
   code=row['code_insee'];assert re.fullmatch(r'(?:[0-9]{5}|2[AB][0-9]{3})',code) and code not in result and row['type']=='all' and code.startswith(row['code_dep']),code
   result[code]=row
 return result
a,b,c=map(read,files);assert set(a)==set(b)==set(c) and len(a)>34000
dates={r['date'] for rows in (a,b,c) for r in rows.values()};assert len(dates)==1;date=dates.pop();dt=datetime.date.fromisoformat(date)
assert (dt.month,dt.day) in [(3,31),(6,30),(9,30),(12,31)],date
edition=f'{dt.year}_T{(dt.month-1)//3+1}'
tech=['elig_ftth','elig_coax','elig_cu','elig_thdr','elig_4gf','elig_hdr','elig_sat'];debit=['inel_hd','elig_hd05','elig_hd3','elig_bhd8','elig_thd30','elig_thd100','elig_thd1g'];fields=['locaux']+tech+debit
groups=collections.defaultdict(dict);total=0
for code in sorted(a):
 r,s,t=a[code],b[code],c[code]
 for field in ('nom_com','code_dep','nbr','date','type'):assert r[field]==s[field]==t[field],(code,field)
 n=int(r['nbr']);values=[int(s[k]) for k in tech]+[int(t[k]) for k in debit];assert n>=0 and all(0<=v<=n for v in values),code
 assert all(int(t[x])>=int(t[y]) for x,y in zip(debit[1:],debit[2:])),code
 groups[r['code_dep']][code]=[r['nom_com'],n,*values];total+=n
assert total>40_000_000
out.mkdir(parents=True,exist_ok=True)
shards=[]
for dep,rows in sorted(groups.items()):
 content=json.dumps({'schema':'cim-fibre-communes-1','edition':edition,'date':date,'rows':rows},ensure_ascii=False,separators=(',',':'))+'\n'
 path=out/(dep+'.json');path.write_text(content,encoding='utf-8');shards.append({'dep':dep,'count':len(rows),'bytes':path.stat().st_size,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()})
source_meta=json.loads((src/'source-meta.json').read_text()) if (src/'source-meta.json').exists() else {}
for name,entry in source_meta.items():assert name in files and isinstance(entry.get('etag'),str) and entry['bytes']==(src/name).stat().st_size
meta={'schema':'cim-fibre-communes-catalogue-1','edition':edition,'date':date,'fields':['nom']+fields,'source':'ARCEP — Ma connexion internet, statistiques communales, tous locaux','license':'Licence Ouverte 2.0','source_url':'https://www.data.gouv.fr/datasets/ma-connexion-internet','sources':{name:{'url':f'https://data.arcep.fr/fixe/maconnexioninternet/statistiques/{edition}/commune/{name}','sha256':hashlib.sha256((src/name).read_bytes()).hexdigest(),**source_meta.get(name,{})} for name in files},'communes':len(a),'locaux':total,'depts':shards}
(out/'catalogue.json').write_text(json.dumps(meta,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
print(json.dumps({'edition':edition,'communes':len(a),'locaux':total,'departements':len(groups),'bytes':sum(x['bytes'] for x in shards)+(out/'catalogue.json').stat().st_size}))
