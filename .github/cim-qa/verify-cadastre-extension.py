"""Independent exact numeric geometry and ID comparison, source vs generated shards."""
import collections,gzip,hashlib,json,math,pathlib,sys,os
R=pathlib.Path(os.environ['CIM_PCI_CACHE']);OUT=R/'cadastre-extension';sha=lambda b:hashlib.sha256(b).hexdigest()
def sig(value):return sha(json.dumps(value,ensure_ascii=False,separators=(',',':'),sort_keys=True,allow_nan=False).encode())
def verify(dep):
 p=OUT/dep;proof=json.load(open(p/'proof.json'));compact=json.loads(gzip.decompress((R/f'{dep}.json.gz').read_bytes()));expected={};count=0;missing=0
 for c,m in proof['units'].items():
  raw=(p/c/'index.json').read_bytes();assert sha(raw)==m['index_sha256'];idx=json.loads(raw);assert idx['rows']==m['rows'] and idx['family']=='cadastre';ids=set();total=0
  for sh in idx['shards']:
   data=(p/c/sh['file']).read_bytes();assert sha(data)==m['shard_sha256'][sh['file']];d=json.loads(gzip.decompress(data));assert d['code']==c and d['fields']==idx['fields'] and len(d['rows'])==sh['count'];total+=len(d['rows'])
   for row in d['rows']:
    id,sec,num,key,lon,lat,area,gt,g,x0,x1,y0,y1=row;assert id not in expected and id not in ids;ids.add(id);assert gt==g['type'];assert sh['bbox'][0]<=x0<=x1<=sh['bbox'][2] and sh['bbox'][1]<=y0<=y1<=sh['bbox'][3];assert lon==(x0+x1)/2 and lat==(y0+y1)/2;expected[id]=sig([id,sec,num,key,area,g]);missing+=int(area is None)
  assert total==idx['rows'] and ids==set(compact['codes'][c]);count+=total
 source=R/f'cadastre-{dep}-20260901.json.gz';matched=0
 with gzip.open(source,'rt',encoding='utf8') as f:
  assert f.readline().strip()=='{"type":"FeatureCollection","features":['
  for line in f:
   line=line.strip()
   if line==']}':break
   if not line:continue
   final=line.endswith(']}');line=line[:-2] if final else line
   q=json.loads(line.rstrip(','));a=q['properties'];i=a['id']
   if i in expected:
    c=a['commune'];pre=a['prefixe'];sec=a['section'];num=str(a['numero']).zfill(4);key='|'.join([c,'' if pre=='000' else pre,sec,str(int(num))]);assert expected.pop(i)==sig([i,sec,num,key,a.get('contenance'),q['geometry']]);matched+=1
   if final:break
 assert not expected and matched==count;result={'dep':dep,'units':len(proof['units']),'parcels_verified':matched,'missing_source_contenance':missing,'bytes':proof['total_bytes'],'shards':proof['total_shards'],'status':'EXACT_GEOMETRY_AND_FIELDS','publication':False};(p/'verification.json').write_text(json.dumps(result,indent=2));print(json.dumps(result),flush=True)
if __name__=='__main__':verify(sys.argv[1])
