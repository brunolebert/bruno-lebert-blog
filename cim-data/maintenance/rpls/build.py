import json,csv,zipfile,glob,collections,io,openpyxl,math,gzip,hashlib,pathlib
base=pathlib.Path('rpls-reprise'); out=base/'cim-data/rpls';z=zipfile.ZipFile(base/'insee.zip'); iris={r['CodGeo']:r for r in csv.DictReader(z.read('data_RPLS2025_Iris.csv').decode('utf-8-sig').splitlines(),delimiter=';')};z=zipfile.ZipFile(base/'national.zip'); w=openpyxl.load_workbook(io.BytesIO(z.read(z.namelist()[0])),read_only=True,data_only=True); com={str(r[2]):r for r in w['COMMUNE'].iter_rows(min_row=7,max_col=11,values_only=True)}
fs=[f for p in sorted(base.glob('contours-*.json')) for f in json.load(open(p))['features']];assert len(fs)==len({f['properties']['code_iris'] for f in fs});codes={x['properties']['code'] for x in json.load(open('dvf-reprise/base/cim-prix-residentiel.json'))['features']}; assert {f['properties']['code_insee'] for f in fs}==codes

def shape(a):
 if len(a)==2 and all(isinstance(v,(int,float)) for v in a): return [round(a[0],5), round(a[1],5)]
 return [shape(i) for i in a]
def pts(a):
 if len(a)==2 and isinstance(a[0],(int,float)):yield a
 else:
  for i in a:yield from pts(i)
def bbox(geoms):
 pts2=[p for g in geoms for p in pts(g['coordinates'])];return [min(p[0] for p in pts2),min(p[1] for p in pts2),max(p[0] for p in pts2),max(p[1] for p in pts2)]
groups=collections.defaultdict(list);counts=collections.Counter();provenance=collections.Counter(); witnesses={}
for f in fs:
 p=f['properties']; c=p['code_insee']; k=p['code_iris']; row=iris.get(k); n=None; scope='IRIS';source='Insee';
 if p['type_iris']=='Z':
  scope='Commune';source='SDES'; rowc=com.get(c);raw=rowc[9] if rowc else None
  if isinstance(raw,int) and raw>=0:n=raw
 elif row and row['Note']=='0' and row['nbLsPls'].isdigit(): n=int(row['nbLsPls']);assert n==0 or n>=11
 g={'type':f['geometry']['type'],'coordinates':shape(f['geometry']['coordinates'])};assert g['type'] in ('Polygon','MultiPolygon'); bb=bbox([g]);assert -180<=bb[0]<=bb[2]<=180 and -90<=bb[1]<=bb[3]<=90
 r={'type':'Feature','geometry':g,'properties':{'code':k,'territoire':c,'nom':p['nom_commune'] if scope=='Commune' else p['nom_iris'],'commune':p['nom_commune'],'n':n,'scope':scope,'source':source},'bbox':bb};groups[c[:3] if c.startswith('97') else c[:2]].append(r);counts['total']+=1;counts['known' if n is not None else 'unknown']+=1;provenance[scope]+=1
 if c in ['13036','13205','31555','75103','69381']: witnesses.setdefault(c,[]).append((k,n,scope))
cat={'schema':'cim-rpls-catalogue-1','reference':'1er janvier 2025','sources':{'iris':'https://www.insee.fr/fr/statistiques/9057420','communes':'https://www.statistiques.developpement-durable.gouv.fr/54-millions-de-logements-locatifs-sociaux-en-france-au-1er-janvier-2025','contours':'https://www.data.gouv.fr/datasets/contours-iris-r-2'},'input_sha256':{x:hashlib.sha256((base/x).read_bytes()).hexdigest() for x in ['insee.zip','national.zip']},'counts':dict(counts),'territories':len(codes),'shards':[]}
for dep,rr in sorted(groups.items()):
 name=dep+'.json.gz'; data={'type':'FeatureCollection','schema':'cim-rpls-group-1','features':rr}; raw=json.dumps(data,ensure_ascii=False,separators=(',',':')).encode();(out/name).write_bytes(gzip.compress(raw,compresslevel=9,mtime=0));cat['shards'].append({'file':name,'bbox':bbox([f['geometry'] for f in rr]),'count':len(rr)})
(out/'catalogue.json').write_text(json.dumps(cat,ensure_ascii=False,separators=(',',':')));print(cat['counts'],provenance,len(cat['shards']),sum(f.stat().st_size for f in out.iterdir()));print('witnesses',[(k,len(v),sum(n or 0 for _,n,_ in v)) for k,v in witnesses.items()]);assert witnesses['13036']==[('130360000',129,'Commune')]
