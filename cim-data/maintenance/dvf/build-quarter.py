from pathlib import Path
import pandas as pd,numpy as np,collections,json,os,gc

obj=json.load(open('base/quartiers-marches.json'))
f=obj['features']
paris=json.load(open('quarter-sources/paris.geojson'));lyon=json.load(open('quarter-sources/lyon.geojson'))
assert len(paris['features'])==80 and len(lyon['features'])==36
def convert(source,city):
 result=[]
 for q in source['features']:
  props=q['properties']
  if city=='Paris':code='751'+str(props['c_ar']).zfill(2);name=props['l_qu'];qid=props['c_quinsee'];lic='ODbL 1.0';url='https://opendata.paris.fr/explore/dataset/quartier_paris/'
  else:code='6938'+str(props['numero_arrondissement']);name=props['nom'];qid=str(props['code']);lic='Licence Ouverte 2.0';url='https://data.grandlyon.com/portail/fr/jeux-de-donnees/perimetres-conseil-quartier-commune-lyon/info'
  assert q['geometry']['type'] in ['Polygon','MultiPolygon'] and name
  result.append({'type':'Feature','geometry':q['geometry'],'properties':{'nom':name,'commune':city,'code':code,'quartier_id':qid,'source':url,'licence':lic,'marches':{}}})
 return result
p80=convert(paris,'Paris');l36=convert(lyon,'Lyon')
f=f+p80+l36
assert len(f)==268

cols=['id_mutation','date_mutation','nature_mutation','valeur_fonciere','code_commune','id_parcelle','code_type_local','type_local','surface_reelle_bati','nombre_pieces_principales','adresse_numero','adresse_suffixe','adresse_code_voie','longitude','latitude']
localkey=['id_mutation','id_parcelle','type_local','surface_reelle_bati','nombre_pieces_principales','adresse_numero','adresse_suffixe','adresse_code_voie']
cities={'Marseille':[str(13200+i) for i in range(1,17)],'Bordeaux':['33063'],'Nantes':['44109'],'Paris':['751'+str(i).zfill(2) for i in range(1,21)],'Lyon':['6938'+str(i) for i in range(1,10)]}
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
audit={}
for period,name in [('2025','full-2025.csv.gz'),('2026_S1','full-2026-s1.csv.gz')]:
 x=pd.read_csv(name,usecols=cols,dtype={k:'string[pyarrow]' for k in cols if k not in ['valeur_fonciere','surface_reelle_bati','longitude','latitude']},low_memory=False)
 x=x[x.nature_mutation.isin(['Vente',"Vente en l'état futur d'achèvement",'Vente en l’état futur d’achèvement','Adjudication'])]
 x=x[x.code_type_local.isin(['1','2','4'])].drop_duplicates(subset=localkey)
 x=x[~x.duplicated(['id_mutation'],keep=False)].copy()
 x['p']=x.valeur_fonciere/x.surface_reelle_bati
 x=x[x.p.between(0.0000001,100000)&x.type_local.isin(['Maison','Appartement'])].copy()
 for city,codes in cities.items():
  y=x[x.code_commune.isin(codes)].copy()
  alln=len(y);y=y[y.longitude.notna()&y.latitude.notna()];points=y[['longitude','latitude']].to_numpy();assign=np.zeros((len(y),),dtype=np.int16);members={}
  for i,q in enumerate(f):
   if q['properties']['commune']!=city:continue
   ix=geomcontains(points,q['geometry']);members[i]=ix;assign+=ix
  ambiguous=int((assign>1).sum());unmatched=int((assign==0).sum());single=int((assign==1).sum())
  audit[city+'_'+period]={'raw_eligible':alln,'geocoded':len(y),'assigned_once':single,'outside':unmatched,'ambiguous_excluded':ambiguous}
  for i,ix in members.items():
   subset=y[ix&(assign==1)]
   for kind in ['Maison','Appartement']:
    f[i]['properties']['marches'].setdefault(kind,{})[period]=stats(subset[subset.type_local==kind].p.to_numpy())
  print(city,period,audit[city+'_'+period],flush=True)
 del x;gc.collect()
obj.setdefault('metadata',{})['cim_dvf_method_20261230']='Même sélection monolocale que les marchés communaux ; 2025 et 2026_S1 réévalués par inclusion du point DVF dans un contour de quartier unique ; hors contours ou ambigu exclus ; seuil 30, types distincts. Le total historique 2021–2026 antérieur reste historique non comparable.'
obj['metadata']['cim_dvf_qualification_20261230']=audit
out=Path('result/cim-data');out.mkdir(parents=True,exist_ok=True)
obj['features']=f[:152]
(out/'quartiers-marches.json').write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':')))
# Keep ODbL database distinct from LO datasets, share it under ODbL with attribution.
for city,collection,lic,outname,src in [('Paris',f[152:232],'ODbL 1.0','quartiers-paris-marches.json','https://opendata.paris.fr/explore/dataset/quartier_paris/'),('Lyon',f[232:],'Licence Ouverte 2.0','quartiers-lyon-marches.json','https://www.data.gouv.fr/datasets/conseils-de-quartier-de-la-commune-de-lyon')]:
 metadata={'source':src,'attribution':'Ville de '+city,'licence':lic,'licence_url':'https://opendatacommons.org/licenses/odbl/1-0/' if city=='Paris' else 'https://www.etalab.gouv.fr/licence-ouverte-open-licence/','dvf_source':'https://www.data.gouv.fr/datasets/demandes-de-valeurs-foncieres-geolocalisees','method':'CIM Data : sélection monolocale et localisation dans un contour unique ; ambiguïtés exclues ; seuil 30, types distincts.','qualification':{k:v for k,v in audit.items() if k.startswith(city+'_')}}
 (out/outname).write_text(json.dumps({'type':'FeatureCollection','metadata':metadata,'features':collection},ensure_ascii=False,separators=(',',':')))
assert len(f)==268
print('quartiers',len(f),'qualification',json.dumps(audit,ensure_ascii=False))
