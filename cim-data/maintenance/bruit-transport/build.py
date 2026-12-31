from osgeo import ogr,osr,gdal
import numpy as np, pathlib, math,json,gzip,hashlib,random
ogr.UseExceptions();gdal.UseExceptions()
ROOT=pathlib.Path(__file__).parent; OUT=ROOT/'packed';OUT.mkdir(exist_ok=True)
dx=.0002; N=500; channels=['R_LD','R_LN','F_LD','F_LN']
source=ROOT/'wgs.gpkg'
if source.exists(): source.unlink()
dst=ogr.GetDriverByName('GPKG').CreateDataSource(str(source))
srs=osr.SpatialReference();srs.ImportFromEPSG(4326);srs.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
for c in channels:
 layer=dst.CreateLayer(c,srs,ogr.wkbUnknown)
 layer.CreateField(ogr.FieldDefn('val',ogr.OFTInteger))
 layer.StartTransaction()
 for dep in ['013','084']:
  src=ogr.Open(str(next((ROOT/dep).rglob('*'+c.replace('_','_A_')+'*.shp'))))
  l=src.GetLayer(); orig=l.GetSpatialRef();orig.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER); tr=osr.CoordinateTransformation(orig,srs)
  for f in l:
   geom=f.GetGeometryRef().Clone();geom.Transform(tr)
   o=ogr.Feature(layer.GetLayerDefn());o.SetField('val',int(f['LEGENDE']));o.SetGeometry(geom);layer.CreateFeature(o)
 layer.CommitTransaction()
dst=None
dst=ogr.Open(str(source)); ex=[dst.GetLayerByName(c).GetExtent() for c in channels]
x0=math.floor(min(e[0] for e in ex)*10);x1=math.ceil(max(e[1] for e in ex)*10);y0=math.floor(min(e[2] for e in ex)*10);y1=math.ceil(max(e[3] for e in ex)*10)
W=(x1-x0)*N;H=(y1-y0)*N; print('extent',x0,x1,y0,y1,W,H,flush=True)
rs=gdal.GetDriverByName('MEM').Create('',W,H,4,gdal.GDT_Byte);rs.SetGeoTransform((x0/10,dx,0,y1/10,0,-dx));rs.SetProjection(srs.ExportToWkt())
for i,c in enumerate(channels):
 l=dst.ExecuteSQL('SELECT * FROM "'+c+'" ORDER BY val ASC')
 gdal.RasterizeLayer(rs,[i+1],l,options=['ATTRIBUTE=val']);dst.ReleaseResultSet(l)
 print('raster',c,flush=True)
def rle(a):
 v=a.ravel(); breaks=np.flatnonzero(np.r_[True,v[1:]!=v[:-1],True]); result=[]
 for a,b in zip(breaks[:-1],breaks[1:]):
  if v[a]: result.extend([int(a),int(b-a),int(v[a])])
 return result
def point(lon,lat):
 x=int(math.floor((lon-x0/10)/dx));y=int(math.floor((y1/10-lat)/dx));return [int(i) for i in rs.ReadAsArray(x,y,1,1).ravel()]
rows={}; count=0; proofs=[]; random.seed(123)
for ty in range(y0,y1):
 tiles={}
 for tx in range(x0,x1):
  a=rs.ReadAsArray((tx-x0)*N,(y1-ty-1)*N,N,N)
  if not np.any(a):continue
  encoded=[rle(b) for b in a]
  for j,enc in enumerate(encoded):
   check=np.zeros(N*N,np.uint8)
   for k in range(0,len(enc),3):
    start,n,val=enc[k:k+3];check[start:start+n]=val
   assert np.array_equal(check.reshape(N,N),a[j])
  tiles[str(tx)]=encoded;count+=1
  if len(proofs)<40:
   for want in [True,False]:
    ids=np.flatnonzero(np.any(a,axis=0).ravel()==want)
    if len(ids):
     idx=int(random.choice(ids));r,col=divmod(idx,N);lon=tx/10+(col+.5)*dx;lat=(ty+1)/10-(r+.5)*dx
     proofs.append((lon,lat,[int(v) for v in a[:,r,col]]))
 if tiles:
  p=OUT/f'{ty}.json.gz';p.write_bytes(gzip.compress(json.dumps(tiles,separators=(',',':')).encode(),mtime=0));rows[str(ty)]={'path':p.name,'tiles':sorted(int(k) for k in tiles),'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'bytes':p.stat().st_size}
index={'schema':1,'step':dx,'tileSize':N,'channels':channels,'departements':['13','84'],'year':2022,'licence':'LO 2.0','source':'https://www.data.gouv.fr/datasets/cartes-de-bruit-strategiques-des-reseaux-routiers-et-ferroviaires-non-concedes-directive-europeenne-2002-49-ce/','rows':rows,'tileCount':count,'range':'2022 grandes infrastructures non concédées, hors contours non synonyme de silence'}
(OUT/'index.json').write_text(json.dumps(index,ensure_ascii=False,separators=(',',':')))
def check_wgs(lon,lat,vals):
 pointg=ogr.Geometry(ogr.wkbPoint);pointg.AddPoint_2D(lon,lat);out=[]
 for c in channels:
  l=dst.GetLayerByName(c);l.SetSpatialFilter(pointg)
  v=max((f.GetField('val') for f in l if f.GetGeometryRef().Intersects(pointg)),default=0);out.append(v)
  l.SetSpatialFilter(None)
 assert vals==out,(lon,lat,vals,out)
for lon,lat,vals in proofs: check_wgs(lon,lat,vals)
witnesses=[]
for key,lon,lat in [('Eyragues AB0002',4.839669235,43.84299095),('Eyragues AB0005',4.840229765,43.84266463)]:
 vals=point(lon,lat);col=math.floor((lon-x0/10)/dx);row=math.floor((y1/10-lat)/dx);check_wgs(x0/10+(col+.5)*dx,y1/10-(row+.5)*dx,vals);witnesses.append({'place':key,'lon':lon,'lat':lat,'classes':vals})
proof={'tiles':count,'rows':len(rows),'bytes':sum(x['bytes'] for x in rows.values()),'source_center_checks':len(proofs),'witnesses':witnesses,'sample':proofs}
(ROOT/'proof.json').write_text(json.dumps(proof,indent=2));print(json.dumps(proof,ensure_ascii=False)[:500])
