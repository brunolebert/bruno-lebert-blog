"""Independent numeric source verification of every rendered geometry and held source row."""
import gzip,json,hashlib,re,collections
import os
from pathlib import Path
p=Path(os.environ["CIM_FINAL_CACHE"]);q=json.load(open(p/'proof.json'));sources=json.load(open(p/'sources.json'));sha=lambda b:hashlib.sha256(b).hexdigest();sig=lambda x:sha(json.dumps(x,ensure_ascii=False,separators=(',',':'),sort_keys=True,allow_nan=False).encode());tot=collections.Counter()
for c,m in q['units'].items():
 f=p/'raw'/f'{c}.json.gz';assert sha(f.read_bytes())==m['source_sha256']==sources['units'][c]['sha256'];out=p/'generated'/c;raw=(out/'index.json').read_bytes();assert sha(raw)==m['index_sha256'];idx=json.loads(raw);expect={};size=len(raw)
 for sh in idx['shards']:
  b=(out/sh['file']).read_bytes();assert sha(b)==m['shard_sha256'][sh['file']];size+=len(b);d=json.loads(gzip.decompress(b));assert d['code']==c and d['fields']==idx['fields'] and len(d['rows'])==sh['count']
  for r in d['rows']:
   i,sec,num,key,lon,lat,area,gt,g,x0,x1,y0,y1=r;assert i not in expect and gt==g['type'];assert sh['bbox'][0]<=x0<=x1<=sh['bbox'][2] and sh['bbox'][1]<=y0<=y1<=sh['bbox'][3];assert lon==(x0+x1)/2 and lat==(y0+y1)/2
   expect[i]=sig([i,sec,num,key,area,g]);tot['missing_contenance']+=area is None;tot['fractional_contenance']+=type(area) is float and not area.is_integer()
 assert size==m['bytes'] and len(expect)==idx['rows']==m['rows'];tot['bytes']+=size;tot['files']+=len(idx['shards'])+1
 held={v['idu'] for v in m['held']};assert not (held&set(expect));count=0
 with gzip.open(f,'rt',encoding='utf8') as stream:
  assert stream.readline().strip()=='{"type":"FeatureCollection","features":['
  for line in stream:
   line=line.strip()
   if line==']}':break
   if not line:continue
   final=line.endswith(']}');line=line[:-2] if final else line
   x=json.loads(line.rstrip(','));a=x['properties'];i=a['id'];count+=1;assert a['commune']==c and i==x['id']
   pre=a['prefixe'];sec=a['section'];num=str(a['numero']).zfill(4)
   if i in held:
    assert not (re.fullmatch(c+r'\d{3}[A-Z0-9]{2}\d{4}',i) and i==c+pre+sec.zfill(2)+num and num.isdigit())
    held.remove(i);tot['held']+=1
   else:
    key='|'.join([c,'' if pre=='000' else pre,sec,str(int(num))]);assert expect.pop(i)==sig([i,sec,num,key,a.get('contenance'),x['geometry']]);tot['verified']+=1
   if final:break
 assert not expect and not held and count==m['source_rows'];tot['source_rows']+=count
assert tot['verified']==q['totals']['rows'] and tot['held']==q['held_count'] and tot['bytes']==q['totals']['bytes'] and tot['missing_contenance']==q['totals']['missing_contenance'] and tot['fractional_contenance']==q['totals']['fractional_contenance']
r={'status':'PASS_EXACT_SOURCE_GEOMETRY','communes':len(q['units']),'counts':dict(tot),'publication':False};(p/'verification.json').write_text(json.dumps(r,indent=2));print(r)
