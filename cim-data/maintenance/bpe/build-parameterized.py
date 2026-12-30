from pathlib import Path
import pyarrow.parquet as pq,pyarrow.compute as pc,pyarrow as pa,pandas as pd,collections,json,gzip,hashlib,math
import sys,os,re
if len(sys.argv)!=3:raise SystemExit('Usage: python build.py INPUT_DIRECTORY OUTPUT_CIM_DATA_DIRECTORY')
root=Path(sys.argv[1]).resolve();outroot=Path(sys.argv[2]).resolve()
edition=os.environ.get('CIM_BPE_EDITION','2025-12-2026'); m=re.fullmatch(r'(20\d{2})-(0[1-9]|1[0-2])-(20\d{2})',edition); assert m,'Édition BPE invalide';year,month,release=m.groups();months=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];reference=f'BPE millésime {year}, diffusion actualisée {months[int(month)-1]} {release}'
source_file=root/'BPE.parquet' if (root/'BPE.parquet').exists() else root/('BPE'+year[-2:]+'.parquet')
nav={r['code']:r for r in json.load(open(root/'territoires-navigation.json'))['territoires']}
types=pd.read_csv(root/'types.csv',dtype=str)
# Same categories used by the existing map, with a new everyday shops category.
def cat(r):
 t,s,d,l=r.TYPEQU,r.SDOM,r.DOM,r.LIBELLE_TYPEQU
 if t in ['A206','A207','A208']:return 'public'
 if s=='A1':return 'securite' if ('POLICE' in l or 'GENDARMERIE' in l) else 'public'
 if d=='B' or t=='A203':return 'commerces'
 if s in ['C1','C2','C3','C4','C5']:return 'ecoles'
 if s=='D1':return 'hopitaux'
 if s=='D2' or (s=='D3' and t!='D303'):return 'sante'
 if t in ['E102','E107','E108','E109']:return 'transports'
 if s in ['F1','F2']:return 'sports'
 if s=='F3':return 'culture'
 if 'VÉTÉRINAIRE' in l:return 'veterinaires'
 return None
lookup={}
for r in types.itertuples():
 c=cat(r)
 if c:lookup[r.TYPEQU]={'label':r.LIBELLE_TYPEQU,'category':c}
columns=['DEPCOM','TYPEQU','NOMRS','QUALITE_XY','QUALITE_GEOLOC','STATUT_DIFFUSION','LONGITUDE','LATITUDE']
p=pq.ParquetFile(source_file)
alln=p.metadata.num_rows
points=collections.defaultdict(list);counts=collections.Counter();quality=collections.Counter();seen=set()
for batch in p.iter_batches(batch_size=100000,columns=columns):
 t=pa.Table.from_batches([batch])
 mask=pc.and_(pc.is_in(t['DEPCOM'],value_set=pa.array(list(nav))),pc.is_in(t['TYPEQU'],value_set=pa.array(list(lookup))))
 selected=t.filter(mask).to_pylist();counts['eligible_types_territories']+=len(selected)
 for r in selected:
  code,t=r['DEPCOM'],r['TYPEQU'];c=lookup[t]['category']
  if r['STATUT_DIFFUSION']=='P':counts['diffusion_partielle_exclue']+=1;continue
  if r['STATUT_DIFFUSION'] not in ['O','_Z']:counts['diffusion_indeterminee_exclue']+=1;continue
  if c=='sante' and t.startswith('D2') and r['STATUT_DIFFUSION']!='O':counts['medical_non_public_exclu']+=1;continue
  if r['QUALITE_XY']!='B' or r['QUALITE_GEOLOC'] not in ['11','_Z']:counts['coordonnees_insuffisantes_exclues']+=1;continue
  try:x,y=float(r['LONGITUDE']),float(r['LATITUDE'])
  except:counts['coordonnees_absentes']+=1;continue
  if not(math.isfinite(x) and math.isfinite(y) and -180<=x<=180 and -90<=y<=90 and (x or y)):counts['coordonnees_absentes']+=1;continue
  b=nav[code]['emprise']
  # Ignore improbable geocoding in another commune (tolerance 200m on simplified bounds)
  if not(b[0]-.002<=x<=b[2]+.002 and b[1]-.002<=y<=b[3]+.002):counts['hors_emprise_exclus']+=1;continue
  # Only institution/facility names; no names of individual professionals or SIRET/address fields.
  name=str(r['NOMRS'] or '')[:120].strip() if c in ['public','securite','ecoles','hopitaux','transports','culture'] else ''
  if name.startswith('_') or name.lower() in ('nan','none','non renseigne'):name=''
  row=[t,round(x,5),round(y,5),name]
  key=(code,*row)
  if key in seen:counts['doublons_stricts_exclus']+=1;continue
  seen.add(key);points[code].append(row);quality[c]+=1
out=outroot/'bpe';out.mkdir(parents=True,exist_ok=True)
cat={}
deps=collections.defaultdict(list)
for code,rows in sorted(points.items()):
 rows.sort(key=lambda r:(r[0],r[1],r[2],r[3]))
 dep=code[:3] if code.startswith('97') else code[:2]
 size=len(gzip.compress(json.dumps(rows,ensure_ascii=False,separators=(',',':')).encode(),mtime=0))
 deps[dep].append((code,rows,size))
 cat[code]={'bbox':nav[code]['emprise'],'count':len(rows),'categories':dict(collections.Counter(lookup[r[0]]['category'] for r in rows))}
for dep,rows in sorted(deps.items()):
 group=[];size=0;idx=0
 def flush():
  global group,size,idx
  if not group:return
  name=f'{dep}-{idx:02d}.json.gz'
  obj={'schema':'cim-bpe-group-1','edition':edition,'territoires':{c:r for c,r,_ in group}}
  (out/name).write_bytes(gzip.compress(json.dumps(obj,ensure_ascii=False,separators=(',',':')).encode(),compresslevel=9,mtime=0))
  for c,_,_ in group:cat[c]['file']=name
  group=[];size=0;idx+=1
 for code,rows,n in rows:
  if group and size+n>180000:flush()
  group.append((code,rows,n));size+=n
 flush()
meta={'schema':'cim-bpe-catalogue-1','edition':edition,'source':'https://www.insee.fr/fr/statistiques/8217525','licence':'Licence Ouverte (Insee)','reference':reference,'source_sha256':hashlib.file_digest((source_file).open('rb'),'sha256').hexdigest(),'scope_codes':sorted(nav),'territoires':cat,'types':lookup,'counts':{'source_rows':alln,**dict(counts),'published_markers':sum(len(r) for r in points.values())},'by_category':dict(quality),'limitations':'Coordonnées de bonne qualité uniquement ; exclusions diffusion partielle, géocodage imprécis et coordonnées hors emprise ; noms professionnels individuels non publiés ; pas un recensement en temps réel ; qualité des catégories et couverture variables.'}
(out/'catalogue.json').write_text(json.dumps(meta,ensure_ascii=False,separators=(',',':')))
print(json.dumps({k:meta[k] for k in ['source_sha256','counts','by_category']},ensure_ascii=False));print('territories',len(cat),'shards',len(list(out.glob('*.gz'))),'bytes',sum(f.stat().st_size for f in out.glob('*')))
