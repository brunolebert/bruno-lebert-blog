"""Bounded Gironde official source stage; produces an artifact only, no published writes."""
import hashlib,json,os,sys,tempfile,urllib.request,re
from pathlib import Path
from reconcile_group import qualify,reference_index
from reconcile import digest
import pci_reference_refresh as pci_refresh
DEP=os.environ.get('CIM_BAN_DEP','33');assert DEP in {'13','33','44','69','75','92','93','94'},'Département hors périmètre';SOURCE=f'https://adresse.data.gouv.fr/data/ban/adresses/latest/csv/adresses-{DEP}.csv.gz';MAX=40*1024*1024
UA={'User-Agent':'CIM-Data-Quality/1.0 (BAN actualisation semantique multi-territoires)','Accept-Encoding':'identity'}
def meta(headers):
 etag,modified,size=headers.get('ETag'),headers.get('Last-Modified'),headers.get('Content-Length')
 if not etag or not modified or not size:raise ValueError('Métadonnées source incomplètes')
 size=int(size)
 if not 0<size<=MAX:raise ValueError('Volume source hors garde')
 return {'etag':etag,'last_modified':modified,'bytes':size,'source':SOURCE}
def head():
 with urllib.request.urlopen(urllib.request.Request(SOURCE,headers=UA,method='HEAD'),timeout=20) as r:return meta(r.headers)
def fingerprint(root,source,remote=None):
 rt=root/'runtime';cat=json.loads((rt/'ban-bundles/catalog.json').read_text());codes={c:m for c,m in cat['territoires'].items() if c.startswith(DEP)};assert codes
 files={m.get('file',c+'.json.gz'):m.get('sha256',m.get('file_sha256')) for c,m in codes.items()};assert all(files.values())
 for f,h in files.items():
  assert re.fullmatch(r'(?:[0-9A-Z]{5}|group-[0-9A-Z]{2,3}-[0-9]{2})\.json\.gz',f)
  assert digest((rt/'ban-bundles'/f).read_bytes())==h,'Dossier installé non conforme au catalogue'
 pci={};ref=reference_index(rt,DEP)
 if ref:pci['reference']={'sha256':ref[0]['sha256'],'source_sha256':ref[0]['source_sha256'],'edition':ref[0]['edition']}
 for c in sorted(codes):
  if ref and c in ref[1]:continue
  p=rt/'cadastre'/c/'index.json'
  if not p.exists():p=p.with_name('_index.json')
  if p.exists():
   data=p.read_bytes();doc=json.loads(data);assert doc['code']==c and doc['family']=='cadastre'
   shards={}
   for e in doc['shards']:
    f=e['file'];assert re.fullmatch(r'part-[A-Za-z0-9-]+\.json\.gz',f);shards[f]=digest((p.parent/f).read_bytes())
   pci[c]={'index':digest(data),'shards':shards}
 algorithm=digest(b''.join(Path(__file__).with_name(f).read_bytes() for f in ('stage-group.py','reconcile_group.py','reconcile.py','pci_reference_refresh.py')))
 return digest(json.dumps({'source':source,'bundles':files,'pci_indexes':pci,'pci_latest':remote,'algorithm':algorithm},sort_keys=True,separators=(',',':')).encode())[:24]
def stage(root,out,expect):
 a=head();ref=reference_index(root/'runtime',DEP);remote=pci_refresh.latest(DEP) if ref else None;assert fingerprint(root,a,remote)==expect,'Source ou périmètre changé depuis détection'
 if ref and remote['edition']!=ref[0]['edition']:
  proof=pci_refresh.stage(root,out,DEP,remote);v={'department':DEP,'scope':proof['codes'],'source_sha256':proof['source_sha256'],'proof':{},'candidate_files':{proof['file']:{'sha256':proof['sha256']}},'publication':False,'pci_refresh_required':True,'previous_pci_edition':ref[0]['edition'],'new_pci_edition':remote['edition'],'fingerprint':expect};(out/'BAN_GROUP_PROOF.json').write_text(json.dumps(v,indent=2));print(json.dumps(v,indent=2));return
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
  ref=reference_index(root/'runtime',DEP);proof.update(source=a,fingerprint=expect,pci_reference_edition=ref[0]['edition'] if ref else None,pci_reference_sha256=ref[0]['sha256'] if ref else None,license='Licence Ouverte v2.0',official_documentation='https://doc.adresse.data.gouv.fr/docs/documentation-generale/utiliser-la-base-adresse-nationale/les-fichiers-de-la-base-adresse-nationale')
  (out/'BAN_GROUP_PROOF.json').write_text(json.dumps(proof,ensure_ascii=False,indent=2));print(json.dumps(proof,ensure_ascii=False,indent=2))
if __name__=='__main__':
 mode=sys.argv[1];root=Path(sys.argv[2])
 if mode=='--check':
  a=head();ref=reference_index(root/'runtime',DEP);remote=pci_refresh.latest(DEP) if ref else None;fp=fingerprint(root,a,remote);print(json.dumps({**a,'pci_reference_edition':ref[0]['edition'] if ref else None,'pci_latest':remote,'fingerprint':fp}))
  if os.environ.get('GITHUB_OUTPUT'):
   with open(os.environ['GITHUB_OUTPUT'],'a') as f:f.write('fingerprint='+fp+'\n')
 elif mode=='--stage':stage(root,Path(sys.argv[3]),os.environ['CIM_BAN_EXPECTED'])
 else:raise SystemExit('Usage --check or --stage')
