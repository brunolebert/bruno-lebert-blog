"""One bounded official BAN source, candidate artifact only. No overwrite."""
import hashlib,json,os,sys,tempfile,urllib.request,datetime
from pathlib import Path
from reconcile import reconcile,CODES,digest
SOURCE='https://adresse.data.gouv.fr/data/ban/adresses/latest/csv/adresses-06.csv.gz'
MAX=20*1024*1024
UA={'User-Agent':'CIM-Data-Quality/1.0 (BAN actualisation semantique)','Accept-Encoding':'identity'}
def meta(headers):
 etag=headers.get('ETag');modified=headers.get('Last-Modified');size=headers.get('Content-Length')
 if not etag or not modified or not size:raise ValueError('Métadonnées source incomplètes')
 size=int(size)
 if not 0<size<=MAX:raise ValueError('Volume source hors garde')
 return {'etag':etag,'last_modified':modified,'bytes':size,'source':SOURCE}
def fingerprint(m):return digest(json.dumps(m,sort_keys=True,separators=(',',':')).encode())[:24]
def head():
 with urllib.request.urlopen(urllib.request.Request(SOURCE,headers=UA,method='HEAD'),timeout=20) as r:
  return meta(r.headers)
def installed(root):
 j=json.loads((root/'runtime/ban-bundles/catalog.json').read_text());assert j['sources']['06.csv.gz']['source']==SOURCE
 return j['sources']['06.csv.gz']['sha256']
def scope_fingerprint(root,m):
 j=json.loads((root/'runtime/ban-bundles/catalog.json').read_text());data={c:j['territoires'][c]['sha256'] for c in CODES};
 for c in CODES:
  p=root/'runtime/cadastre'/c/'index.json'
  if not p.exists():p=p.with_name('_index.json')
  if p.exists():data[c+'-pci-index']=digest(p.read_bytes())
 data['algorithm']=digest(Path(__file__).read_bytes()+Path(__file__).with_name('reconcile.py').read_bytes())
 return fingerprint({'source':m,'context':data})
def stage(root,out,expect):
 a=head();assert scope_fingerprint(root,a)==expect,'Source ou périmètre changé depuis détection'
 out.mkdir(parents=True,exist_ok=True)
 with tempfile.TemporaryDirectory() as td:
  raw=Path(td)/'source.csv.gz'
  with urllib.request.urlopen(urllib.request.Request(SOURCE,headers=UA),timeout=40) as r:
   b=meta(r.headers);assert b==a,'Source modifiée entre HEAD et GET'
   total=0;h=hashlib.sha256()
   with raw.open('wb') as f:
    while True:
     x=r.read(128*1024)
     if not x:break
     total+=len(x)
     if total>MAX:raise RuntimeError('Volume source hors garde')
     h.update(x);f.write(x)
   assert total==a['bytes'],'Taille téléchargée non conforme'
  assert head()==a,'Source modifiée pendant extraction'
  proof=reconcile(raw,root,out)
  result={'source':a,'fingerprint':expect,'source_sha256':h.hexdigest(),'previous_source_sha256':installed(root),'license':'Licence Ouverte v2.0','official_documentation':'https://doc.adresse.data.gouv.fr/docs/documentation-generale/utiliser-la-base-adresse-nationale/les-fichiers-de-la-base-adresse-nationale','scope':list(CODES),'proof':proof,'publication':False}
  (out/'BAN_SEMANTIC_PROOF.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
  print(json.dumps(result,ensure_ascii=False,indent=2))
if __name__=='__main__':
 mode=sys.argv[1];root=Path(sys.argv[2]);installed(root)
 if mode=='--check':
  a=head();fp=scope_fingerprint(root,a);print(json.dumps({**a,'fingerprint':fp}))
  if os.environ.get('GITHUB_OUTPUT'):
   with open(os.environ['GITHUB_OUTPUT'],'a') as f:f.write('fingerprint='+fp+'\n')
 elif mode=='--stage':stage(root,Path(sys.argv[3]),os.environ['CIM_BAN_EXPECTED'])
 else:raise SystemExit('Usage --check or --stage')
