"""Detect an official TempoGéo release and stage a separate, filtered ODbL candidate.
No external API calls on user interactions; never writes public data or publishes.
A new release must be checked for attribution/licence and functional non-regression.
"""
from pathlib import Path
from urllib.parse import urlencode,urlsplit
import urllib.request,json,hashlib,gzip,csv,math,re,collections,tempfile,os,sys
PRODUCER='6af743a8f704039ac13cf6ca';BASE='https://www.data.gouv.fr/api/1/datasets/';CURRENT_QUERY='Bâtiments du parc du logement social';MAX_SOURCE=100*1024**2

def compact(v):return json.dumps(v,ensure_ascii=False,separators=(',',':')).encode('utf-8')
def sha(b):return hashlib.sha256(b).hexdigest()
def get_json(url):
 u=urlsplit(url);assert u.scheme=='https' and u.hostname=='www.data.gouv.fr' and u.path.startswith('/api/1/datasets/')
 with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'CIM Data (public source monitoring)'}),timeout=25) as r:
  assert urlsplit(r.geturl()).hostname=='www.data.gouv.fr';b=r.read(5_000_001);assert len(b)<=5_000_000
 return json.loads(b)
def year(title):
 m=re.fullmatch(r'Bâtiments du parc du logement social (20\d{2})',str(title).strip(),re.I);return int(m[1]) if m else None
def choose(search):
 candidates=[(year(x.get('title')),x) for x in search.get('data',[]) if (x.get('organization') or {}).get('id')==PRODUCER and year(x.get('title'))];assert candidates,'Jeu du producteur non trouvé';latest=max(x[0] for x in candidates);found=[x[1] for x in candidates if x[0]==latest];assert len(found)==1,'Plusieurs jeux candidats, arbitrage nécessaire';return latest,found[0]['id']
def describe(d):
 assert (d.get('organization') or {}).get('id')==PRODUCER and d.get('license')=='odc-odbl','Producteur ou licence modifié(e)';y=year(d.get('title'));assert y
 slug=d.get('slug');assert slug and re.fullmatch('[a-z0-9-]+',slug)
 candidates=[r for r in d.get('resources',[]) if str(r.get('format','')).lower()=='csv.gz' and 'api tabulaire' in str(r.get('title','')).casefold()];assert len(candidates)==1,'Ressource source ambiguë';r=candidates[0];u=urlsplit(r['url']);assert u.scheme=='https' and u.hostname=='static.data.gouv.fr' and u.path.endswith('.csv.gz') and not u.username and not u.password and not u.fragment;check=r.get('checksum') or {};assert check.get('type')=='sha1' and re.fullmatch('[a-f0-9]{40}',check.get('value','')),'Empreinte officielle inconnue';size=r.get('filesize');assert isinstance(size,int) and 1024<size<=MAX_SOURCE
 return {'edition':str(y),'dataset_id':d['id'],'producer_id':PRODUCER,'resource_id':r['id'],'resource_sha1':check['value'],'resource_last_modified':r['last_modified'],'source':'https://www.data.gouv.fr/datasets/'+slug+'/','source_file':r['url'],'source_bytes':size,'license':'ODbL 1.0'}
def discover():
 query=BASE+'?'+urlencode({'q':CURRENT_QUERY,'organization':PRODUCER,'page_size':20});y,d=choose(get_json(query));actual=describe(get_json(BASE+d+'/'));assert int(actual['edition'])==y and actual['dataset_id']==d;return actual
def fingerprint(meta):return sha(compact({k:meta[k] for k in ('dataset_id','resource_id','resource_sha1','resource_last_modified','source_file','edition')}))[:24]
def changed(meta,installed):
 assert int(meta['edition'])>=int(installed['edition']),'Source antérieure à la version installée';return any(meta[k]!=installed.get(k) for k in ('dataset_id','resource_id','resource_sha1','resource_last_modified','source_file','edition'))
def download(meta,path):
 req=urllib.request.Request(meta['source_file'],headers={'User-Agent':'CIM Data (public source qualification)'});h1=hashlib.sha1();h2=hashlib.sha256();n=0
 with urllib.request.urlopen(req,timeout=60) as r,path.open('wb') as f:
  assert urlsplit(r.geturl()).hostname=='static.data.gouv.fr','Redirection source non qualifiée'
  while True:
   part=r.read(1024*1024)
   if not part:break
   n+=len(part);assert n<=min(MAX_SOURCE,meta['source_bytes']);h1.update(part);h2.update(part);f.write(part)
 assert n==meta['source_bytes'] and h1.hexdigest()==meta['resource_sha1'],'Taille ou empreinte officielle non conforme'
 return h2.hexdigest()
def morton(x,y):
 def part(v):v&=0xffff;v=(v|(v<<8))&0x00ff00ff;v=(v|(v<<4))&0x0f0f0f0f;v=(v|(v<<2))&0x33333333;v=(v|(v<<1))&0x55555555;return v
 return part(x)|(part(y)<<1)
def pack(source,out,meta,source_sha):
 assert not out.exists();out.mkdir(parents=True);assert re.fullmatch('[a-f0-9]{64}',source_sha)
 counts=collections.Counter();excluded=collections.Counter();seen=set();deps=collections.defaultdict(list);codes=set()
 with gzip.open(source,'rt',encoding='utf-8-sig',newline='') as f:
  reader=csv.DictReader(f,delimiter=';');assert {'code_insee','dep','certitude_sociale','id_bat','lon','lat'}.issubset(reader.fieldnames),'Schéma changé'
  for r in reader:
   status=r['certitude_sociale'];assert status in ('1 Sûr','2 Probable','3 Incertain','4 Annexe'),'Classe inconnue';counts[status]+=1
   if status not in ('1 Sûr','2 Probable'):continue
   code,dep,idb=r['code_insee'],r['dep'],r['id_bat'];key=1 if status=='1 Sûr' else 2
   if not re.fullmatch(r'(?:[0-9]{5}|2[AB][0-9]{3})',code) or not re.fullmatch(r'(?:[0-9]{2,3}|2A|2B)',dep) or not re.fullmatch(r'BATIMENT[0-9A-Z]{16}',idb):excluded['invalid_join_key']+=1;continue
   try:x,y=float(r['lon']),float(r['lat'])
   except ValueError:excluded['missing_coordinate']+=1;continue
   if not all(map(math.isfinite,(x,y))) or not(-180<=x<=180 and -90<=y<=90) or (x==0 and y==0):excluded['invalid_coordinate']+=1;continue
   assert idb not in seen,'Identifiant dupliqué, jointure à qualifier';seen.add(idb);codes.add(code);deps[dep].append([round(x,6),round(y,6),code,key,idb[8:]])
 assert len(seen)==counts['1 Sûr']+counts['2 Probable']-sum(excluded.values()) and len(seen)>0
 groups={};total=0
 for dep,rows in sorted(deps.items()):
  xmin=min(r[0] for r in rows);xmax=max(r[0] for r in rows);ymin=min(r[1] for r in rows);ymax=max(r[1] for r in rows)
  def sk(r):return morton(int(65535*(r[0]-xmin)/max(xmax-xmin,1e-8)),int(65535*(r[1]-ymin)/max(ymax-ymin,1e-8)))
  rows.sort(key=lambda r:(sk(r),r[4]))
  for start in range(0,len(rows),5000):
   block=rows[start:start+5000];name=f'{dep}-{start//5000:02d}.json.gz';bbox=[min(r[0] for r in block),min(r[1] for r in block),max(r[0] for r in block),max(r[1] for r in block)];raw=gzip.compress(compact({'schema':'cim-social-building-group-1','edition':meta['edition'],'rows':block}),compresslevel=9,mtime=0);(out/name).write_bytes(raw);groups[name]={'bbox':bbox,'count':len(block),'sha256':sha(raw),'bytes':len(raw)};total+=len(block)
 assert total==len(seen)
 attribution="Bâtis du parc social "+meta['edition']+", © TempoGéo — d'après le RPLS (SDES), les fichiers des personnes morales (DGFiP), SIRENE (INSEE), la BD TOPO (IGN), la Base Adresse Nationale et le Référentiel National des Bâtiments — ODbL 1.0"
 index={**meta,'schema':'cim-social-building-index-1','source_sha256':source_sha,'license_url':'https://opendatacommons.org/licenses/odbl/1-0/','attribution':attribution,'description':'Identification statistique, non juridique et non opposable. Classes 1 « Sûr » et 2 « Probable » uniquement. Point de repère du bâti, pas adresse de logement ni identité de ses occupants. Les annexes et les cas incertains sont exclus ; l’absence de repère n’exclut pas un logement social.','fields':['longitude','latitude','code_insee','certitude_1_ou_2','suffixe_identifiant_BATIMENT'],'counts_source':dict(counts),'counts_excluded':dict(excluded),'points':len(seen),'communes':len(codes),'groups':groups}
 (out/'index.json').write_bytes(compact(index));(out/'README.txt').write_text('CIM Data — base dérivée indépendante, édition '+meta['edition']+'\n'+attribution+'\nODbL 1.0 : https://opendatacommons.org/licenses/odbl/1-0/ ; DbCL 1.0 : https://opendatacommons.org/licenses/dbcl/1-0/\nSource : '+meta['source']+'\nRepères statistiques, sans logement, adresse nominative ni occupant. CANDIDAT : mention source et conditions à requalifier avant publication. Les fragments sont librement téléchargeables selon index.json.\n');return index

def stage(root,output,meta=None,download_fn=download):
 installed=json.loads((root/'social-buildings/index.json').read_text());meta=meta or discover();fp=fingerprint(meta);expected=os.environ.get('CIM_TEMPO_EXPECTED_FINGERPRINT');assert not expected or expected==fp,'Source changée depuis le contrôle'
 if not changed(meta,installed):print('AUCUN SIGNAL TempoGéo ; aucun téléchargement');return
 assert not output.exists();output.mkdir(parents=True)
 with tempfile.TemporaryDirectory(prefix='cim-tempo-source-') as tmp:
  source=Path(tmp)/'source.csv.gz';source_sha=download_fn(meta,source);idx=pack(source,output/'social-buildings',meta,source_sha)
 manifest={'status':'CANDIDAT_NON_PUBLIE_A_QUALIFIER','fingerprint':fp,'source':meta,'points_old':installed['points'],'points_new':idx['points'],'counts_excluded':idx['counts_excluded'],'requires_review':True,'checks_required':['licence et attribution exactes de la nouvelle édition','exclusions, attrition et doublons','tests statiques et navigateur candidat','publication autorisée et recette publique']};(output/'TEMPO_REFRESH_MANIFEST.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2));print(json.dumps(manifest,ensure_ascii=False))
if __name__=='__main__':
 if len(sys.argv)<3:raise SystemExit('Usage: stage-social.py --check ROOT | ROOT OUTPUT')
 if sys.argv[1]=='--check':
  installed=json.loads((Path(sys.argv[2])/'social-buildings/index.json').read_text());m=discover();different=changed(m,installed);fp=fingerprint(m);print(json.dumps({'source':m,'changed':different,'fingerprint':fp},ensure_ascii=False));
  if os.environ.get('GITHUB_OUTPUT'):
   with open(os.environ['GITHUB_OUTPUT'],'a') as f:f.write(f'changed={str(different).lower()}\nfingerprint={fp}\n')
 else:stage(Path(sys.argv[1]),Path(sys.argv[2]))
