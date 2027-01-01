import numpy as np,pathlib,json,gzip,hashlib,math,struct
ROOT=pathlib.Path(__file__).parent;OUT=ROOT/'grouped';OUT.mkdir(exist_ok=True)
OPS=['OF','BOUY','FREE','SFR0'];W=26000;H=24000;N=800;STEP=50;X0=0;YMAX=7200000
data=[np.memmap(ROOT/(op+'.bin'),dtype=np.uint8,mode='r',shape=(H,W)) for op in OPS]
counts=[np.zeros(4,dtype=np.int64) for op in OPS];groups={};source={}
for op in OPS:
 if op=='OF':
  source[op]={'bytes':120462720,'sha256':'9f92fe2a4e1143a691d8848f00666825ffdfe108d5a410c854b5db71e6309a5c','etag':'"15f7100f3ae1234988835d44a69f81a9"'}
 else:
  code,n,h,etag=(ROOT/(op+'-download.txt')).read_text().split();assert code==op;source[op]={'bytes':int(n),'sha256':h,'etag':etag}
for gy in range(math.ceil(H/N)):
 for gx in range(math.ceil(W/N)):
  a=np.zeros((N,N),np.uint8);height=min(N,H-gy*N);width=min(N,W-gx*N)
  for k,op in enumerate(OPS):
   b=np.asarray(data[k][gy*N:gy*N+height,gx*N:gx*N+width]);counts[k]+=np.bincount(b.ravel(),minlength=4);a[:height,:width]|=b<<(2*k)
  if not np.any(a):continue
  name=f'{gx}-{gy}.bin.gz';z=np.vstack((a[:1],a[1:]^a[:-1]));payload=struct.pack('<4sHH',b'C4G1',gx,gy)+z.tobytes();b=gzip.compress(payload,compresslevel=9,mtime=0);p=OUT/name;p.write_bytes(b);check=gzip.decompress(b);assert struct.unpack('<4sHH',check[:8])==(b'C4G1',gx,gy);assert np.array_equal(np.bitwise_xor.accumulate(np.frombuffer(check[8:],np.uint8).reshape((N,N)),axis=0),a)
  groups[f'{gx}-{gy}']={'file':name,'sha256':hashlib.sha256(b).hexdigest(),'bytes':len(b)}
for k,op in enumerate(OPS):
 proof=json.loads((ROOT/(op+'-proof.json')).read_text());assert counts[k].tolist()==[proof['class_counts'][str(i)] for i in range(4)]
index={'schema':1,'edition':'2026_T3','technology':'4G data','source_url':'https://data.arcep.fr/mobile/couvertures_theoriques/2026_T3/Metropole/00_Metropole/','documentation':'https://data.arcep.fr/mobile/couvertures_theoriques/documentation_couverture.md','licence':'Licence Ouverte','projection':'EPSG:2154','grid':{'x0':X0,'ymax':YMAX,'step':STEP,'width':W,'height':H,'tile':N},'encoding':'gzip C4G1 + gx,gy uint16 LE + vertical XOR delta 1 byte each cell: bit pairs (OF, BOUY, FREE, SFR0), 0 outside mapped contour, 1 CL, 2 BC, 3 TBC; row north-south','operators':OPS,'groups':groups,'sources':source}
(OUT/'index.json').write_text(json.dumps(index,ensure_ascii=False,separators=(',',':')));print('groups',len(groups),'bytes',sum(g['bytes'] for g in groups.values()),'max',max(g['bytes'] for g in groups.values()),'counts', [x.tolist() for x in counts],flush=True)
