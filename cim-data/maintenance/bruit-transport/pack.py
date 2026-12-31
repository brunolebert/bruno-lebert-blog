import json,gzip,base64,hashlib,pathlib
ROOT=pathlib.Path(__file__).parent;src=ROOT/'packed';out=ROOT/'compact';out.mkdir(exist_ok=True)
j=json.loads((src/'index.json').read_text())
def varint(x,b):
 while x>=128:b.append((x&127)|128);x>>=7
 b.append(x)
def encode(a):
 b=bytearray();last=0
 for i in range(0,len(a),3):
  st,n,v=a[i:i+3];varint(st-last,b);varint(n,b);b.append(v);last=st+n
 return base64.b64encode(b).decode()
def decode(s):
 b=base64.b64decode(s);i=0;last=0;a=[]
 def get():
  nonlocal i
  n=0;k=0
  while True:
   q=b[i];i+=1;n|=(q&127)<<k;k+=7
   if q<128:return n
 while i<len(b):
  st=last+get();n=get();v=b[i];i+=1;a.extend([st,n,v]);last=st+n
 return a
for y,meta in j['rows'].items():
 a=json.loads(gzip.decompress((src/meta['path']).read_bytes()))
 b={x:[encode(c) for c in cs] for x,cs in a.items()}
 assert {x:[decode(c) for c in cs] for x,cs in b.items()}==a
 p=out/meta['path'];p.write_bytes(gzip.compress(json.dumps(b,separators=(',',':')).encode(),mtime=0));meta.update(sha256=hashlib.sha256(p.read_bytes()).hexdigest(),bytes=p.stat().st_size)
j['schema']=2;j['encoding']='base64 varint gap,length puis octet classe, ordre ligne nord-sud'
(out/'index.json').write_text(json.dumps(j,ensure_ascii=False,separators=(',',':')))
print('tiles',j['tileCount'],'bytes',sum(v['bytes'] for v in j['rows'].values()),'max',max(v['bytes'] for v in j['rows'].values()))
