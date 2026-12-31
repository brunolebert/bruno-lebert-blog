"""Detect quarterly official PCI editions and stage compact membership references only."""
import collections,gzip,hashlib,json,re,tempfile,urllib.parse,urllib.request
from pathlib import Path
MAX_PCI=200*1024*1024
UA={'User-Agent':'CIM-Data-Quality/1.0 (PCI reference edition)','Accept-Encoding':'identity'}
def source_url(dep):
 assert dep in {'69','92','93','94'};return f'https://cadastre.data.gouv.fr/data/etalab-cadastre/latest/geojson/departements/{dep}/cadastre-{dep}-parcelles.json.gz'
def metadata(response,dep):
 u=urllib.parse.urlsplit(response.geturl());assert u.scheme=='https' and u.hostname in ('cadastre.s3.rbx.io.cloud.ovh.net','cadastre.data.gouv.fr')
 m=re.search(r'/etalab-cadastre/(\d{4}-\d{2}-\d{2})/geojson/departements/'+dep+r'/cadastre-'+dep+r'-parcelles\.json\.gz$',u.path);assert m,'Édition PCI non identifiable dans la redirection officielle'
 h=response.headers;size=int(h.get('Content-Length','0'));etag=h.get('ETag');modified=h.get('Last-Modified');assert etag and modified and 0<size<=MAX_PCI,'Édition PCI hors garde'
 return {'edition':m.group(1),'bytes':size,'etag':etag,'last_modified':modified,'source':source_url(dep)}
def latest(dep):
 with urllib.request.urlopen(urllib.request.Request(source_url(dep),headers=UA,method='HEAD'),timeout=30) as r:return metadata(r,dep)
def parse(raw,codes,dep):
 result=collections.defaultdict(list);seen=set();count=0
 with gzip.open(raw,'rt',encoding='utf-8') as f:
  assert f.readline().strip()=='{"type":"FeatureCollection","features":['
  footer=False
  for line in f:
   line=line.strip()
   if line==']}':footer=True;break
   if not line:continue
   final=line.endswith(']}');line=line[:-2] if final else line
   q=json.loads(line.rstrip(','));assert q['type']=='Feature';p=q['properties'];c=p['commune'];i=p['id'];assert q['id']==i and re.fullmatch(c+r'\d{3}[A-Z0-9]{2}\d{4}',i);count+=1
   if c in codes:assert i not in seen;seen.add(i);result[c].append(i)
   if final:footer=True;break
  assert footer and set(result)==set(codes);assert not f.read().strip()
 return {c:sorted(v) for c,v in sorted(result.items())},count

def stage(root,out,dep,expected):
 assert latest(dep)==expected
 cat=json.loads((root/'runtime/ban-bundles/catalog.json').read_text());codes={c for c in cat['territoires'] if c.startswith(dep)};assert codes
 with tempfile.TemporaryDirectory() as td:
  raw=Path(td)/'pci.geojson.gz';h=hashlib.sha256();n=0
  with urllib.request.urlopen(urllib.request.Request(source_url(dep),headers=UA),timeout=120) as r:
   assert metadata(r,dep)==expected
   with raw.open('wb') as f:
    while True:
     b=r.read(128*1024)
     if not b:break
     n+=len(b);assert n<=MAX_PCI;h.update(b);f.write(b)
  assert n==expected['bytes'] and latest(dep)==expected;sets,total_features=parse(raw,codes,dep)
 out.mkdir(exist_ok=True,parents=True);data={'schema':'cim-pci-reference-index-1','department':dep,'edition':expected['edition'],'source':source_url(dep),'source_sha256':h.hexdigest(),'license':'Licence Ouverte v2.0','codes':sets};b=gzip.compress(json.dumps(data,ensure_ascii=False,separators=(',',':')).encode(),mtime=0);(out/f'{dep}.json.gz').write_bytes(b);proof={'department':dep,'edition':expected['edition'],'source_sha256':h.hexdigest(),'source_features':total_features,'codes':len(codes),'ids':sum(map(len,sets.values())),'file':f'{dep}.json.gz','sha256':hashlib.sha256(b).hexdigest(),'bytes':len(b),'publication':False,'requires_catalogue_and_QA':True};(out/'PCI_REFERENCE_CANDIDATE.json').write_text(json.dumps(proof,indent=2));return proof
