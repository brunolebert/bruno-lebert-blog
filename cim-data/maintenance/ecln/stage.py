"""Qualify official ECLN publication metadata; stage only if newer. No publication."""
from pathlib import Path
from urllib.parse import urlsplit
import urllib.request,json,hashlib,re,os,sys,datetime
from build import build,RID,period_end
DATASET='689c42e5b7af275751ed8625';PRODUCER='681a1272bfa84b075f9531e1';DATA='https://www.data.gouv.fr/api/1/datasets/'+DATASET+'/';DIDO='https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1/datafiles/'+RID
def receive(url,limit):
 u=urlsplit(url);assert u.scheme=='https' and u.hostname in ('www.data.gouv.fr','data.statistiques.developpement-durable.gouv.fr') and not u.username and not u.password
 req=urllib.request.Request(url,headers={'User-Agent':'CIM Data qualification ECLN'})
 with urllib.request.urlopen(req,timeout=45) as r:
  f=urlsplit(r.geturl());assert f.scheme==u.scheme and f.hostname==u.hostname and f.path==u.path and f.query==u.query,'Destination modifiée'
  b=r.read(limit+1);assert len(b)<=limit,'Source trop volumineuse'
 return b
def metadata(dataset,meta):
 assert dataset['id']==DATASET and dataset['organization']['id']==PRODUCER and dataset['license']=='fr-lo','Producteur ou licence non conforme'
 assert len([r for r in dataset['resources'] if r.get('format')=='csv' and r.get('url')==DIDO+'/csv'])==1,'Ressource source absente ou ambiguë'
 assert meta['rid']==RID and meta['legal_notice']=='SDES' and re.fullmatch(r'20\d{2}-(?:0[1-9]|1[0-2])',meta['millesime'])
 latest=period_end(meta['temporal_coverage']['end'])
 for k in ('last_modified','published'):assert datetime.datetime.fromisoformat(meta[k].replace('Z','+00:00')).tzinfo is not None
 return {'edition':meta['millesime'],'latest':latest,'last_modified':meta['last_modified'],'published':meta['published'],'url':DIDO+'/csv?millesime='+meta['millesime']}
def discover():
 d=json.loads(receive(DATA,2_000_000));m=json.loads(receive(DIDO,2_000_000));return metadata(d,m),m
def fingerprint(m):return hashlib.sha256(json.dumps(m,sort_keys=True,separators=(',',':')).encode()).hexdigest()[:24]
def changed(m,installed):
 assert m['edition']>=installed['edition'] and m['latest']>=installed['latest'],'Édition ou trimestre antérieurs'
 assert m['last_modified']>=installed['source_last_modified'],'Source antérieure'
 return m['edition']!=installed['edition'] or m['latest']!=installed['latest'] or m['last_modified']!=installed['source_last_modified'] or m['published']!=installed['source_published']
def stage(root,out,discover_fn=discover,receive_fn=receive):
 old=json.loads((root/'ecln/departements.json').read_text());m,meta=discover_fn();expected=os.environ.get('CIM_ECLN_EXPECTED_FINGERPRINT');fp=fingerprint(m);assert not expected or expected==fp
 if not changed(m,old):print('AUCUN SIGNAL ECLN ; aucun téléchargement');return
 assert not out.exists();raw=receive_fn(m['url'],8_000_000);after,_=discover_fn();assert after==m,'Nouvelle publication pendant la collecte'
 j=build(raw,meta);assert j['latest']==m['latest'];(out/'ecln').mkdir(parents=True)
 (out/'ecln/departements.json').write_text(json.dumps(j,ensure_ascii=False,separators=(',',':')))
 manifest={'status':'CANDIDAT_NON_PUBLIE_A_QUALIFIER','fingerprint':fp,'source':m,'source_sha256':j['source_sha256'],'department_count':j['department_count'],'periods':j['periods'],'notes':'Licence ouverte, contrôles statiques, cohérence du secret statistique et recette navigateur à refaire. Empreinte calculée sur la réponse officielle, pas checksum publié.'}
 (out/'ECLN_REFRESH_MANIFEST.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2));print(json.dumps(manifest,ensure_ascii=False))
if __name__=='__main__':
 if sys.argv[1]=='--check':
  root=Path(sys.argv[2]);old=json.loads((root/'ecln/departements.json').read_text());m,_=discover();different=changed(m,old);fp=fingerprint(m);print(json.dumps({'source':m,'changed':different,'fingerprint':fp},ensure_ascii=False))
  if os.environ.get('GITHUB_OUTPUT'):
   with open(os.environ['GITHUB_OUTPUT'],'a') as f:f.write(f'changed={str(different).lower()}\nfingerprint={fp}\n')
 else:stage(Path(sys.argv[1]),Path(sys.argv[2]))
