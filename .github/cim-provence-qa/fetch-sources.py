import os,urllib.request,hashlib,json,shutil
from pathlib import Path
r=Path(os.environ['CIM_PCI_CACHE']);s=Path(__file__).parent
meta=json.load(open(s/'source.json'))
def fetch(url,p,size,digest,etag=None):
 def head():
  with urllib.request.urlopen(urllib.request.Request(url,method='HEAD'),timeout=30) as resp:return resp.headers.get('ETag'),int(resp.headers.get('Content-Length','0')),resp.headers.get('Last-Modified')
 before=head();assert before[1]==size and (etag is None or before[0]==etag),('SOURCE_CHANGED',url,before)
 h=hashlib.sha256();n=0
 with urllib.request.urlopen(url,timeout=120) as a,p.open('wb') as f:
  assert a.headers.get('ETag')==before[0]
  while b:=a.read(1024*1024):n+=len(b);assert n<=size;h.update(b);f.write(b)
 assert n==size and h.hexdigest()==digest and head()==before,('SOURCE_CHANGED',url,n,h.hexdigest())
 print('Source exacte',p.name,n,h.hexdigest(),flush=True)
fetch(meta['source'],r/'cadastre-13-20260901.json.gz',meta['bytes'],meta['sha256'],meta['etag'])
fetch('https://adresse.data.gouv.fr/data/ban/adresses/latest/csv/adresses-13.csv.gz',r/'ban-13.csv.gz',18886349,'8abe247a1b616052805e12d7e6b7ced1d0410f2afa32b9aa480996b6ca4c8d8a')
shutil.copy2(s/'source.json',r/'source.json')
