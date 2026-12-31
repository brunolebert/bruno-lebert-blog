"""Generate exact official geometry for the 54 selected, currently unprovisioned communes."""
import importlib.util,json,gzip,hashlib,math,re,sys
import os
from pathlib import Path
p=Path(os.environ["CIM_FINAL_CACHE"])
spec=importlib.util.spec_from_file_location('pci_geometry',Path(__file__).with_name('geometry-helpers.py'));g=importlib.util.module_from_spec(spec);spec.loader.exec_module(g)
sha=lambda b:hashlib.sha256(b).hexdigest()
source=json.load(open(p/'sources.json'));nav={v['code']:v for v in json.load(open(p/'navigation.json'))['territoires']};cat=json.load(open(p/'base-catalogue.json'))['units'];assert set(source['units'])==set(nav)-set(cat) and len(source['units'])==54
def rows(f):
 with gzip.open(f,'rt',encoding='utf8') as stream:
  assert stream.readline().strip()=='{"type":"FeatureCollection","features":[';footer=False
  for line in stream:
   line=line.strip()
   if line==']}':footer=True;break
   if not line:continue
   final=line.endswith(']}');line=line[:-2] if final else line
   q=json.loads(line.rstrip(','));yield q
   if final:footer=True;break
  assert footer and not stream.read().strip()
proof={}
for c,m in source['units'].items():
 f=p/'raw'/f'{c}.json.gz';assert f.stat().st_size==m['bytes'] and sha(f.read_bytes())==m['sha256'];out=p/'generated'/c;out.mkdir(exist_ok=True)
 vals=[];seen=set();held=[];count=0
 for q in rows(f):
  a=q['properties'];count+=1;i=a['id'];assert q['id']==i and a['commune']==c and i not in seen;seen.add(i)
  pre=a['prefixe'];sec=a['section'];num=str(a['numero']).zfill(4)
  if not (re.fullmatch(c+r'\d{3}[A-Z0-9]{2}\d{4}',i) and i==c+pre+sec.zfill(2)+num and num.isdigit()):
   held.append({'idu':i,'reason':'IDU source non standard, non converti'});continue
  geo=q['geometry'];x0,x1,y0,y1=g.geo_bounds(geo);area=a.get('contenance');assert area is None or type(area) in (int,float) and math.isfinite(area) and area>=0
  vals.append([i,sec,num,'|'.join([c,'' if pre=='000' else pre,sec,str(int(num))]),(x0+x1)/2,(y0+y1)/2,area,geo['type'],geo,x0,x1,y0,y1])
 assert vals and len(vals)+len(held)==count
 bbox=[min(x[9] for x in vals),min(x[11] for x in vals),max(x[10] for x in vals),max(x[12] for x in vals)];vals.sort(key=lambda x:(g.morton(x[4],x[5],bbox),x[0]));shards=[];size=0;hashes={}
 for n in range(0,len(vals),g.MAX_ROWS):
  v=vals[n:n+g.MAX_ROWS];name=f'part-extension-{n//g.MAX_ROWS:04d}.json.gz';data=g.pack({'v':2,'code':c,'fields':g.FIELDS,'rows':v});(out/name).write_bytes(data);size+=len(data);hashes[name]=sha(data);bb=[min(x[9] for x in v),min(x[11] for x in v),max(x[10] for x in v),max(x[12] for x in v)];shards.append({'file':name,'count':len(v),'bbox':bb})
 idx={'v':2,'family':'cadastre','code':c,'source_format':'ETALAB_PCI_GEOJSON_2026-09-01','geometry':'SOURCE_POLYGON','fields':g.FIELDS,'rows':len(vals),'shards':shards};ib=json.dumps(idx,ensure_ascii=False,separators=(',',':')).encode();(out/'index.json').write_bytes(ib);size+=len(ib);a=nav[c]['centre'];point=[a['lon'],a['lat']] if bbox[0]<=a['lon']<=bbox[2] and bbox[1]<=a['lat']<=bbox[3] else [(bbox[0]+bbox[2])/2,(bbox[1]+bbox[3])/2]
 proof[c]={'bbox':bbox,'index':f'cadastre/{c}/index.json','rows':len(vals),'edition':'2026-09-01','exploreAnchor':point,'bytes':size,'shards':len(shards),'missing_contenance':sum(v[6] is None for v in vals),'fractional_contenance':sum(type(v[6]) is float and not v[6].is_integer() for v in vals),'index_sha256':sha(ib),'shard_sha256':hashes,'source_sha256':m['sha256'],'source_rows':count,'held':held}
 print(c,len(vals),size,len(held),flush=True)
d={'schema':'cim-pci-final-54-1','edition':'2026-09-01','units':proof,'totals':{k:sum(v[k] for v in proof.values()) for k in ('rows','bytes','shards','missing_contenance','fractional_contenance','source_rows')},'held_count':sum(len(v['held']) for v in proof.values()),'publication':False}
(p/'proof.json').write_text(json.dumps(d,ensure_ascii=False,indent=2));print(json.dumps(d['totals']),d['held_count'],flush=True)
