"""Capacity/reproducibility candidate: official source polygon geometry, missing units only, no publication."""
import collections,gzip,hashlib,json,math,os,pathlib,re,sys,tempfile
R=pathlib.Path(os.environ['CIM_PCI_CACHE']);OUT=R/'cadastre-extension';MAX_ROWS=1600
FIELDS=['idu','section','numero','dvf_parcelle_key','center_lon','center_lat','contenance','geometry_type','geometry_geojson','min_lon','max_lon','min_lat','max_lat']
sha=lambda b:hashlib.sha256(b).hexdigest()
def geo_bounds(g):
 assert g['type'] in ('Polygon','MultiPolygon');polys=[g['coordinates']] if g['type']=='Polygon' else g['coordinates'];xs=[];ys=[]
 for poly in polys:
  assert poly
  for ring in poly:
   assert len(ring)>=4 and ring[0]==ring[-1]
   for pt in ring:
    assert len(pt)==2 and all(math.isfinite(x) for x in pt);x,y=pt;assert -180<=x<=180 and -90<=y<=90;xs.append(x);ys.append(y)
 assert xs;return min(xs),max(xs),min(ys),max(ys)
def pack(obj):return gzip.compress(json.dumps(obj,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode(),mtime=0)
def morton(x,y,b):
 x=int(max(0,min(65535,(x-b[0])/(b[2]-b[0] or 1)*65535)));y=int(max(0,min(65535,(y-b[1])/(b[3]-b[1] or 1)*65535)));z=0
 for k in range(16):z|=((x>>k)&1)<<(2*k)|((y>>k)&1)<<(2*k+1)
 return z
def run(dep):
 cat=json.load(open(R/'current-cadastre-catalogue.json'));idx=json.loads(gzip.decompress((R/f'{dep}.json.gz').read_bytes()));target={c:set(ids) for c,ids in idx['codes'].items() if c not in cat['units']};assert target
 nav={v['code']:v for v in json.load(open(R/'release-92/candidate/cim-data/runtime/territoires-navigation.json'))['territoires']};src=R/f'cadastre-{dep}-20260901.json.gz';proof={};out=OUT/dep;out.mkdir(exist_ok=True)
 with tempfile.TemporaryDirectory() as td:
  td=pathlib.Path(td);files={c:(td/(c+'.jsonl')).open('w',encoding='utf8') for c in target};seen=collections.defaultdict(set);source_n=0
  with gzip.open(src,'rt',encoding='utf8') as f:
   assert f.readline().strip()=='{"type":"FeatureCollection","features":[';footer=False
   for line in f:
    line=line.strip()
    if line==']}':footer=True;break
    if not line:continue
    final=line.endswith(']}');line=line[:-2] if final else line
    q=json.loads(line.rstrip(','));source_n+=1;p=q['properties'];c=p['commune']
    if c in target:
     id=p['id'];assert id==q['id'] and id in target[c] and id not in seen[c];seen[c].add(id);pre=p['prefixe'];sec=p['section'];num=str(p['numero']).zfill(4);assert id==c+pre+sec.zfill(2)+num;g=q['geometry'];x0,x1,y0,y1=geo_bounds(g);area=p.get('contenance');assert area is None or isinstance(area,int) and area>=0
     row=[id,sec,num,'|'.join([c,'' if pre=='000' else pre,sec,str(int(num))]),(x0+x1)/2,(y0+y1)/2,area,g['type'],g,x0,x1,y0,y1];files[c].write(json.dumps(row,ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n')
    if final:footer=True;break
   assert footer
  for f in files.values():f.close()
  assert all(seen[c]==ids for c,ids in target.items())
  for c in sorted(target):
   rows=[json.loads(l) for l in (td/(c+'.jsonl')).open()];assert len(rows)==len(target[c]);bbox=[min(x[9] for x in rows),min(x[11] for x in rows),max(x[10] for x in rows),max(x[12] for x in rows)];rows.sort(key=lambda x:(morton(x[4],x[5],bbox),x[0]));p=out/c;p.mkdir(exist_ok=True);shards=[];size=0;hashes={}
   for i in range(0,len(rows),MAX_ROWS):
    v=rows[i:i+MAX_ROWS];name=f'part-extension-{i//MAX_ROWS:04d}.json.gz';b=pack({'v':2,'code':c,'fields':FIELDS,'rows':v});(p/name).write_bytes(b);size+=len(b);hashes[name]=sha(b);bb=[min(x[9] for x in v),min(x[11] for x in v),max(x[10] for x in v),max(x[12] for x in v)];shards.append({'file':name,'count':len(v),'bbox':bb})
   index={'v':2,'family':'cadastre','code':c,'source_format':'ETALAB_PCI_GEOJSON_2026-09-01','geometry':'SOURCE_POLYGON','fields':FIELDS,'rows':len(rows),'shards':shards};ib=json.dumps(index,separators=(',',':'),ensure_ascii=False).encode();(p/'index.json').write_bytes(ib);size+=len(ib);anchor=nav[c]['centre'];point=[anchor['lon'],anchor['lat']] if bbox[0]<=anchor['lon']<=bbox[2] and bbox[1]<=anchor['lat']<=bbox[3] else [(bbox[0]+bbox[2])/2,(bbox[1]+bbox[3])/2];proof[c]={'bbox':bbox,'index':f'cadastre/{c}/index.json','rows':len(rows),'edition':'2026-09-01','exploreAnchor':point,'bytes':size,'shards':len(shards),'missing_contenance':sum(v[6] is None for v in rows),'index_sha256':sha(ib),'shard_sha256':hashes}
 summary={'dep':dep,'source_features':source_n,'source_sha256':idx['source_sha256'],'units':proof,'total_rows':sum(v['rows'] for v in proof.values()),'total_bytes':sum(v['bytes'] for v in proof.values()),'total_shards':sum(v['shards'] for v in proof.values()),'publication':False};(out/'proof.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2));print(dep,len(proof),summary['total_rows'],summary['total_bytes'],summary['total_shards'],flush=True)
if __name__=='__main__':run(sys.argv[1])
