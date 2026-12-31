import os,urllib.request,json,hashlib,concurrent.futures,shutil
from pathlib import Path
p=Path(os.environ['CIM_FINAL_CACHE']);script=Path(__file__).parent;src=json.load(open(script/'sources.json'));assert src['edition']=='2026-09-01' and len(src['units'])==54 and src['source_bytes']==42031388
def one(item):
 c,m=item;u=m['source'];f=p/'raw'/f'{c}.json.gz'
 assert u==f'https://cadastre.data.gouv.fr/data/etalab-cadastre/2026-09-01/geojson/communes/{c[:2]}/{c}/cadastre-{c}-parcelles.json.gz'
 h=hashlib.sha256();n=0
 with urllib.request.urlopen(u,timeout=60) as r:
  assert (r.headers.get('ETag'),int(r.headers['Content-Length']),r.headers.get('Last-Modified'))==(m['etag'],m['bytes'],m['last_modified'])
  with f.open('wb') as out:
   while b:=r.read(1024*1024):n+=len(b);assert n<=m['bytes'];h.update(b);out.write(b)
 assert n==m['bytes'] and h.hexdigest()==m['sha256']
 return c,n
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
 for c,n in pool.map(one,src['units'].items()):print(c,n,flush=True)
shutil.copy2(script/'sources.json',p/'sources.json')
print('PASS 54 sources communales identiques, 42031388 octets')
