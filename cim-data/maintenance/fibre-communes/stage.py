"""ARCEP aggregate refresh: three bounded HEAD checks, isolated candidate, no public writes."""
import hashlib,json,os,re,sys,tempfile,subprocess,urllib.request
from urllib.parse import urlsplit
from pathlib import Path
HERE=Path(__file__).resolve().parent
BASE='https://data.arcep.fr/fixe/maconnexioninternet/statistiques/last/commune/'
FILES=('commune.csv','commune_techno.csv','commune_debit.csv')
LIMIT=12_000_000
def allowed(url,name):
 p=urlsplit(url)
 return p.scheme=='https' and p.hostname in ('data.arcep.fr','arcep.s3.rbx.io.cloud.ovh.net') and p.username is None and p.password is None and re.fullmatch(r'/fixe/maconnexioninternet/statistiques/(?:last|20\d{2}_T[1-4])/commune/'+re.escape(name),p.path) is not None
def headers(response,name):
 assert allowed(response.geturl(),name),'Redirection inattendue'
 etag=response.headers.get('ETag');n=response.headers.get('Content-Length')
 assert etag and 1<=len(etag)<=120 and n and n.isdigit() and 0<int(n)<=LIMIT,'Métadonnées ARCEP incomplètes ou taille non autorisée'
 return {'etag':etag,'bytes':int(n)}
def probe():
 result={}
 for name in FILES:
  with urllib.request.urlopen(urllib.request.Request(BASE+name,method='HEAD',headers={'User-Agent':'CIM Data (public source qualification)'}),timeout=20) as r:result[name]=headers(r,name)
 return result
def fingerprint(meta):
 assert set(meta)==set(FILES)
 return hashlib.sha256(json.dumps(meta,sort_keys=True,separators=(',',':')).encode()).hexdigest()[:24]
def changed(installed,new):
 assert set(new)==set(FILES) and set(installed['sources'])==set(FILES)
 return any(new[n]['etag']!=installed['sources'][n].get('etag') or new[n]['bytes']!=installed['sources'][n].get('bytes') for n in FILES)
def download(name,target,expect):
 req=urllib.request.Request(BASE+name,headers={'User-Agent':'CIM Data (public source qualification)'})
 with urllib.request.urlopen(req,timeout=50) as r:
  assert headers(r,name)==expect,'Source modifiée pendant le téléchargement'
  data=r.read(LIMIT+1);assert len(data)==expect['bytes'] and len(data)<=LIMIT,'Taille source incohérente'
 target.write_bytes(data);return hashlib.sha256(data).hexdigest()
def compare_candidate(old,new):
 assert new['date']>=old['date'],'Publication officielle plus ancienne'
 return abs(new['communes']-old['communes'])>old['communes']*.03 or abs(new['locaux']-old['locaux'])>old['locaux']*.15
def main():
 if len(sys.argv)<3:raise SystemExit('Usage: stage.py --check CIM_DATA | --stage CIM_DATA OUTPUT')
 mode=sys.argv[1];root=Path(sys.argv[2]);old=json.loads((root/'fibre-communes/catalogue.json').read_text());meta=probe();sig=fingerprint(meta);different=changed(old,meta)
 print('ARCEP communes : source '+sig+' ; édition installée '+old['edition']+' ; changement='+str(different))
 if mode=='--check':
  if os.environ.get('GITHUB_OUTPUT'):
   with open(os.environ['GITHUB_OUTPUT'],'a') as f:f.write(f'changed={str(different).lower()}\nfingerprint={sig}\n')
  return
 if mode!='--stage' or len(sys.argv)!=4:raise SystemExit('Mode invalide')
 if os.environ.get('CIM_FIBRE_EXPECTED_FINGERPRINT') and os.environ['CIM_FIBRE_EXPECTED_FINGERPRINT']!=sig:raise SystemExit('Source modifiée entre contrôle et préparation')
 if not different:print('Identique : aucune donnée téléchargée.');return
 out=Path(sys.argv[3]).resolve();assert not out.exists(),'Candidat existant : préserver'
 with tempfile.TemporaryDirectory(prefix='cim-fibre-source-') as tmp:
  t=Path(tmp);hashes={n:download(n,t/n,meta[n]) for n in FILES};(t/'source-meta.json').write_text(json.dumps(meta))
  subprocess.run([sys.executable,str(HERE/'build.py'),str(t),str(out)],check=True)
  new=json.loads((out/'fibre-communes/catalogue.json').read_text());assert all(new['sources'][n]['sha256']==hashes[n] for n in FILES)
  review=compare_candidate(old,new)
  manifest={'status':'CANDIDAT_NON_PUBLIE_A_QUALIFIER','fingerprint':sig,'old':old['edition'],'new':new['edition'],'date':new['date'],'communes':new['communes'],'locaux':new['locaux'],'requires_review':review,'source_hashes':hashes}
  (out/'FIBRE_COMMUNES_REFRESH_MANIFEST.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2));print(json.dumps(manifest,ensure_ascii=False))
if __name__=='__main__':main()
