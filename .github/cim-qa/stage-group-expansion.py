"""Bounded Gironde official source stage; produces an artifact only, no published writes."""
import hashlib,json,os,sys,tempfile,urllib.request,re
from pathlib import Path
sys.path.insert(0,str(Path('cim-data/maintenance/ban-semantic').resolve()))
from reconcile_group import qualify
from reconcile import digest
DEP=os.environ.get('CIM_BAN_DEP');assert DEP in {'44','69','75','92','93','94'},'Département hors pilote autorisé';SOURCE=f'https://adresse.data.gouv.fr/data/ban/adresses/latest/csv/adresses-{DEP}.csv.gz';MAX=40*1024*1024
UA={'User-Agent':'CIM-Data-Quality/1.0 (BAN actualisation semantique pilote)','Accept-Encoding':'identity'}
def meta(headers):
 etag,modified,size=headers.get('ETag'),headers.get('Last-Modified'),headers.get('Content-Length')
 if not etag or not modified or not size:raise ValueError('Métadonnées source incomplètes')
 size=int(size)
 if not 0<size<=MAX:raise ValueError('Volume source hors garde')
 return {'etag':etag,'last_modified':modified,'bytes':size,'source':SOURCE}
def head():
 with urllib.request.urlopen(urllib.request.Request(SOURCE,headers=UA,method='HEAD'),timeout=20) as r:return meta(r.headers)
def fingerprint(root,source):
 rt=root/'runtime';cat=json.loads((rt/'ban-bundles/catalog.json').read_text());codes={c:m for c,m in cat['territoires'].items() if c.startswith(DEP)};assert codes
 files={m.get('file',c+'.json.gz'):m.get('sha256',m.get('file_sha256')) for c,m in codes.items()};assert all(files.values())
 for f,h in files.items():
  assert re.fullmatch(r'(?:[0-9A-Z]{5}|group-[0-9A-Z]{2,3}-[0-9]{2})\.json\.gz',f)
  assert digest((rt/'ban-bundles'/f).read_bytes())==h,'Dossier installé non conforme au catalogue'
 pci={}
 for c in sorted(codes):
  p=rt/'cadastre'/c/'index.json'
  if not p.exists():p=p.with_name('_index.json')
  if p.exists():
   data=p.read_bytes();doc=json.loads(data);assert doc['code']==c and doc['family']=='cadastre'
   shards={}
   for e in doc['shards']:
    f=e['file'];assert re.fullmatch(r'part-[A-Za-z0-9-]+\.json\.gz',f);shards[f]=digest((p.parent/f).read_bytes())
   pci[c]={'index':digest(data),'shards':shards}
 algorithm=digest(Path(__file__).read_bytes()+Path('cim-data/maintenance/ban-semantic/reconcile_group.py').read_bytes()+Path('cim-data/maintenance/ban-semantic/reconcile.py').read_bytes())
 return digest(json.dumps({'source':source,'bundles':files,'pci_indexes':pci,'algorithm':algorithm},sort_keys=True,separators=(',',':')).encode())[:24]
def stage(root,out,expect):
 a=head();assert fingerprint(root,a)==expect,'Source ou périmètre changé depuis détection'
 with tempfile.TemporaryDirectory() as td:
  raw=Path(td)/'source.csv.gz';n=0;h=hashlib.sha256()
  with urllib.request.urlopen(urllib.request.Request(SOURCE,headers=UA),timeout=45) as r:
   assert meta(r.headers)==a,'Source modifiée entre HEAD et GET'
   with raw.open('wb') as f:
    while True:
     b=r.read(128*1024)
     if not b:break
     n+=len(b);assert n<=MAX,'Volume source hors garde';h.update(b);f.write(b)
  assert n==a['bytes'] and head()==a,'Source incomplète ou modifiée pendant extraction'
  proof=qualify(root,raw,out,DEP);assert proof['source_sha256']==h.hexdigest()
  proof.update(source=a,fingerprint=expect,license='Licence Ouverte v2.0',official_documentation='https://doc.adresse.data.gouv.fr/docs/documentation-generale/utiliser-la-base-adresse-nationale/les-fichiers-de-la-base-adresse-nationale')
  (out/'BAN_GROUP_PROOF.json').write_text(json.dumps(proof,ensure_ascii=False,indent=2));print(json.dumps(proof,ensure_ascii=False,indent=2))
if __name__=='__main__':
 mode=sys.argv[1];root=Path(sys.argv[2])
 if mode=='--check':
  a=head();fp=fingerprint(root,a);print(json.dumps({**a,'fingerprint':fp}))
  if os.environ.get('GITHUB_OUTPUT'):
   with open(os.environ['GITHUB_OUTPUT'],'a') as f:f.write('fingerprint='+fp+'\n')
 elif mode=='--stage':stage(root,Path(sys.argv[3]),os.environ['CIM_BAN_EXPECTED'])
 else:raise SystemExit('Usage --check or --stage')
