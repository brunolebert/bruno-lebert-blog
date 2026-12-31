"""Check official edition metadata and isolate a new dataset only if changed.
No public writes, no automatic publication. A future rent edition always requires review
of ANIL's guide and unit/reference surfaces before it can pass publication QA.
"""
from pathlib import Path
from urllib.parse import urlsplit
from urllib.error import HTTPError
import urllib.request,json,hashlib,datetime,os,sys
from build import build_abc,build_rent,select_abc,select_rent,valid_meta,ABC_DATASET,RENT_SLUG_PREFIX,TYPES,ORG
API='https://www.data.gouv.fr/api/1/datasets/'
def resource(r):
 u=urlsplit(r['url']);assert u.scheme=='https' and u.hostname=='static.data.gouv.fr' and u.path.startswith('/resources/') and not u.username and not u.password and not u.fragment;assert isinstance(r['filesize'],int) and 1024<r['filesize']<=7_000_000
 h=r.get('checksum')
 if h:assert h['type']=='sha1' and len(h['value'])==40
 datetime.datetime.fromisoformat(r['last_modified'].replace('Z','+00:00'))
 return {'id':r['id'],'url':r['url'],'size':r['filesize'],'last_modified':r['last_modified'],'official_checksum':h}
def receive(url,limit):
 u=urlsplit(url);assert u.scheme=='https' and u.hostname in ('www.data.gouv.fr','static.data.gouv.fr') and not u.username and not u.password
 with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'CIM Data qualification habitat'}),timeout=45) as r:
  assert r.geturl()==url,'Redirection source non qualifiée';b=r.read(limit+1);assert len(b)<=limit
 return b
def metadata(slug):
 return json.loads(receive(API+slug+'/',3_000_000))
def describe_abc(m):
 date,effective,r=select_abc(m)
 return {'kind':'abc','dataset':m['id'],'effective':effective,'effective_iso':date,'resource':resource(r)}
def describe_rent(m):
 y,rs=select_rent(m);guide=[r for r in m['resources'] if r['format']=='pdf' and 'Guide d\'utilisation des données' in r['title']];assert len(guide)==1,'Guide méthodologique non qualifié'
 return {'kind':'loyers','dataset':m['id'],'year':y,'resources':{k:resource(r) for k,r in rs.items()},'guide':resource(guide[0])}
def discover(kind,installed,fetch=metadata):
 if kind=='abc':
  m=fetch(ABC_DATASET);return describe_abc(m),m
 old=int(installed['edition']);now=datetime.date.today().year
 # At most 4 known annual slugs, 404 only is absence. No broad scans.
 assert old<=now+1 and now-old<=4,'Périmètre des éditions à réqualifier'
 for y in range(max(old,now),old-1,-1):
  try:m=fetch(RENT_SLUG_PREFIX+str(y))
  except HTTPError as e:
   if e.code==404 and y>old:continue
   raise
  d=describe_rent(m);assert d['year']==str(y);return d,m
 raise AssertionError('Édition installée absente')
def without_hash(r):return {k:r.get(k) for k in ('id','url','size','last_modified','official_checksum')}
def changed(m,old):
 if m['kind']=='abc':
  assert m['effective_iso']>=old['effective_iso'],'Zonage antérieur'
  a=m['resource'];b=without_hash(old['source_file'])
  assert a['last_modified']>=b['last_modified'],'Source antérieure'
  return a!=b or m['effective_iso']!=old['effective_iso']
 assert int(m['year'])>=int(old['edition']),'Édition antérieure'
 if m['year']!=old['edition']:return True
 # Source guide can change independently, so compare metadata as well as the four CSVs.
 if not old.get('guide_source'):
  raise AssertionError('Guide source de l’édition installée non référencé')
 return any(m['resources'][k]!=without_hash(old['source_files'][k]) for k in TYPES) or m['guide']!=without_hash(old['guide_source'])
def fingerprint(m):return hashlib.sha256(json.dumps(m,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()[:24]
def stage(kind,root,out):
 old=json.loads((root/'habitat'/kind/'index.json').read_text());m,meta=discover(kind,old);fp=fingerprint(m);expected=os.environ.get('CIM_HABITAT_EXPECTED_FINGERPRINT');assert not expected or expected==fp
 if not changed(m,old):print('AUCUN SIGNAL habitat ; aucune donnée téléchargée');return
 assert not out.exists()
 if kind=='abc':
  raw=receive(m['resource']['url'],m['resource']['size']);assert len(raw)==m['resource']['size'];new,_=discover(kind,old);assert new==m
  j=build_abc(meta,raw,out/'habitat'/'abc')
 else:
  inputs={}
  for k,r in m['resources'].items():b=receive(r['url'],r['size']);assert len(b)==r['size'];inputs[k]=b
  guide=receive(m['guide']['url'],m['guide']['size']);assert len(guide)==m['guide']['size'] and guide.startswith(b'%PDF')
  new,_=discover(kind,old);assert new==m
  j=build_rent(meta,inputs,out/'habitat'/'loyers',qualified_year=None,guide=guide)
  # Candidate is intentionally not eligible for UI publication until ANIL guide is reviewed.
  (out/'GUIDE_ANIL_A_QUALIFIER.pdf').write_bytes(guide)
 manifest={'status':'CANDIDAT_NON_PUBLIE_A_QUALIFIER','kind':kind,'fingerprint':fp,'source':m,'rows':j['rows'],'requires_review':True,'notes':'Vérifier licence, géographie, dates, source et recette. Pour les loyers : guide ANIL, surfaces de référence, méthode, unités et attribution obligatoirement requalifiés.'}
 (out/'HABITAT_REFRESH_MANIFEST.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2));print(json.dumps(manifest,ensure_ascii=False))
if __name__=='__main__':
 kind=sys.argv[1];assert kind in ('abc','loyers')
 if sys.argv[2]=='--check':
  old=json.loads((Path(sys.argv[3])/'habitat'/kind/'index.json').read_text());m,_=discover(kind,old);different=changed(m,old);fp=fingerprint(m);print(json.dumps({'source':m,'changed':different,'fingerprint':fp},ensure_ascii=False))
  if os.environ.get('GITHUB_OUTPUT'):
   with open(os.environ['GITHUB_OUTPUT'],'a') as f:f.write(f'changed={str(different).lower()}\nfingerprint={fp}\n')
 else:stage(kind,Path(sys.argv[2]),Path(sys.argv[3]))
