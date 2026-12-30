from pathlib import Path
import pandas as pd,numpy as np,collections,json,os,gc,gzip,sys,hashlib
cols=['id_mutation','date_mutation','nature_mutation','valeur_fonciere','code_commune','id_parcelle','code_type_local','type_local','surface_reelle_bati','nombre_pieces_principales','adresse_numero','adresse_suffixe','adresse_code_voie','longitude','latitude']
localkey=['id_mutation','id_parcelle','type_local','surface_reelle_bati','nombre_pieces_principales','adresse_numero','adresse_suffixe','adresse_code_voie']
def ringcontains(points,ring):
 px,py=points[:,0],points[:,1]
 inside=np.zeros(len(points),dtype=bool)
 for a,b in zip(ring,ring[1:]+ring[:1]):
  ax,ay=a[:2];bx,by=b[:2]
  if by==ay:continue
  hit=((ay>py)!=(by>py))&(px<(bx-ax)*(py-ay)/(by-ay)+ax)
  inside^=hit
 return inside
def geomcontains(points,g):
 polygons=[g['coordinates']] if g['type']=='Polygon' else g['coordinates']
 answer=np.zeros(len(points),dtype=bool)
 for p in polygons:
  ring=p[0];coords=np.asarray(ring)
  subset=np.flatnonzero((points[:,0]>=coords[:,0].min())&(points[:,0]<=coords[:,0].max())&(points[:,1]>=coords[:,1].min())&(points[:,1]<=coords[:,1].max()))
  if len(subset)==0:continue
  a=ringcontains(points[subset],ring)
  for hole in p[1:]:a&=~ringcontains(points[subset],hole)
  answer[subset[a]]=True
 return answer
def stats(v):
 n=len(v)
 return {'n':n,'mediane':round(float(np.median(v)),2) if n>=30 else None,'moyenne':round(float(np.mean(v)),2) if n>=30 else None}

p=Path(sys.argv[1]);period=sys.argv[2];expected=sys.argv[3]
assert hashlib.file_digest(p.open('rb'),'sha256').hexdigest()==expected
zones=collections.defaultdict(list)
for z in Path('source').glob('*.json.gz'):
 for f in json.load(gzip.open(z))['features']:
  d=f['properties']; c=d['territoire']
  if d['scope']!='IRIS' or c in ['33063','44109'] or c.startswith(('132','751','6938','67','68','57','976')):continue
  zones[c].append(f)
zones={c:fs for c,fs in zones.items() if len(fs)>1}
x=pd.read_csv(p,usecols=cols,dtype={k:'string[pyarrow]' for k in cols if k not in ['valeur_fonciere','surface_reelle_bati','longitude','latitude']},low_memory=False)
x=x[x.nature_mutation.isin(['Vente',"Vente en l'état futur d'achèvement",'Vente en l’état futur d’achèvement','Adjudication'])]
x=x[x.code_type_local.isin(['1','2','4'])].drop_duplicates(subset=localkey)
x=x[~x.duplicated(['id_mutation'],keep=False)].copy()
x['p']=x.valeur_fonciere/x.surface_reelle_bati
x=x[x.p.between(0.0000001,100000)&x.type_local.isin(['Maison','Appartement'])&x.code_commune.isin(zones)].copy()
data={};audit={}
for c,fs in zones.items():
 y=x[x.code_commune==c].copy(); alln=len(y);y=y[y.longitude.notna()&y.latitude.notna()];points=y[['longitude','latitude']].to_numpy();assign=np.zeros(len(y),dtype=np.int16);members={}
 for f in fs:
  code=f['properties']['code'];ix=geomcontains(points,f['geometry']);members[code]=ix;assign+=ix
 audit[c]={'all':alln,'geocoded':len(y),'assigned':int((assign==1).sum()),'outside':int((assign==0).sum()),'ambiguous':int((assign>1).sum())}
 assert audit[c]['assigned']+audit[c]['outside']+audit[c]['ambiguous']==len(y)
 data[c]={}
 for code,ix in members.items():
  subset=y[ix&(assign==1)]; data[c][code]={k:stats(subset[subset.type_local==k].p.to_numpy()) for k in ['Maison','Appartement']}
 assert sum(sum(v[k]['n'] for k in ['Maison','Appartement']) for v in data[c].values())==audit[c]['assigned']
print(period,len(data),sum(len(v) for v in data.values()),'assignment', {k:audit.get(k) for k in ['31555','06088','34172','59350','97411']},flush=True)
Path('result').mkdir(exist_ok=True)
Path('result/'+period+'.json').write_text(json.dumps({'period':period,'source_sha256':expected,'statistics':data,'audit':audit},ensure_ascii=False,separators=(',',':')))

