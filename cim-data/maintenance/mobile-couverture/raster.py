from osgeo import ogr,gdal,osr
import numpy as np,pathlib,sys,json,math,random,time
ogr.UseExceptions();gdal.UseExceptions()
ROOT=pathlib.Path(__file__).parent;op=sys.argv[1]
OPS=['OF','BOUY','FREE','SFR0'];CODE={'OF':20801,'BOUY':20820,'FREE':20815,'SFR0':20810}
X0=0;YMAX=7200000;STEP=50;W=26000;H=24000;CLASSES={'CL':1,'BC':2,'TBC':3}
gdal.SetCacheMax(256*1024*1024)
src=ogr.Open(str(ROOT/(op+'.gpkg')));l=src.GetLayer();ext=l.GetExtent()
assert ext[0]>=X0 and ext[1]<=X0+W*STEP and ext[2]>=YMAX-H*STEP and ext[3]<=YMAX
l.ResetReading();counts={}
for f in l:
 assert int(f['operateur'])==CODE[op] and f['techno']=='4G' and f['usage']=='data' and f['date']=='2026-09-30'
 v=f['niveau'];assert v in CLASSES;counts[v]=counts.get(v,0)+1
print(op,'features',counts,'extent',ext,flush=True)
rs=gdal.GetDriverByName('MEM').Create('',W,H,1,gdal.GDT_Byte);rs.SetGeoTransform((X0,STEP,0,YMAX,0,-STEP));rs.SetProjection(l.GetSpatialRef().ExportToWkt())
for cls,val in CLASSES.items():
 l.SetAttributeFilter("niveau = '"+cls+"'")
 t=time.time();gdal.RasterizeLayer(rs,[1],l,burn_values=[val]);print(op,cls,'raster seconds',round(time.time()-t),flush=True)
l.SetAttributeFilter(None)
data=rs.ReadAsArray();assert data.shape==(H,W)
data.tofile(ROOT/(op+'.bin'))
srs=osr.SpatialReference();srs.ImportFromEPSG(4326);srs.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
dest=l.GetSpatialRef();dest.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER);tr=osr.CoordinateTransformation(srs,dest)
seen=[]
def check(row,col,label):
 x=X0+(col+.5)*STEP;y=YMAX-(row+.5)*STEP;p=ogr.Geometry(ogr.wkbPoint);p.AddPoint_2D(x,y);l.SetSpatialFilter(p);vals=[]
 for f in l:
  if f.GetGeometryRef().Intersects(p):vals.append(CLASSES[f['niveau']])
 l.SetSpatialFilter(None);actual=max(vals,default=0);observed=int(data[row,col]);assert observed==actual,(op,row,col,label,observed,actual);seen.append({'label':label,'x':x,'y':y,'class':actual})
for label,lon,lat in [('Eyragues',4.839669235,43.84299095),('Marseille Chave',5.397333,43.295508),('Paris',2.3522,48.8566),('Lyon',4.8357,45.7640),('Nantes',-1.5536,47.2184),('Bordeaux',-0.5792,44.8378),('Eragny',2.0875,49.0183),('Chamonix',6.8694,45.9237),('Toulouse',1.4442,43.6045)]:
 x,y,_=tr.TransformPoint(lon,lat);row=int((YMAX-y)//STEP);col=int((x-X0)//STEP);check(row,col,label)
rnd=random.Random(67)
for v in [0,1,2,3]:
 found=0
 for _ in range(30000):
  row=rnd.randrange(H);col=rnd.randrange(W)
  if data[row,col]==v:check(row,col,'échantillon '+str(v));found+=1
  if found>=3:break
counts_n=np.zeros(4,dtype=np.int64)
for i in range(0,H,200):counts_n+=np.bincount(data[i:i+200].ravel(),minlength=4)
proof={'operator':op,'class_counts':{str(k):int(v) for k,v in enumerate(counts_n)},'features':counts,'extent':ext,'witnesses':seen}
(ROOT/(op+'-proof.json')).write_text(json.dumps(proof,indent=2));print(op,'proof',len(seen),proof['class_counts'],flush=True)
