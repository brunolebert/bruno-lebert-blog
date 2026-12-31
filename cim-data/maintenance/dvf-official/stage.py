"""Metadata-only monitoring, bounded download and period qualification on change.
The huge monthly file is NEVER downloaded: read 32 KiB head/tail ranges only.
Source's dataset temporal_coverage field is stale; do not infer a 5-year range from it.
"""
from pathlib import Path
from urllib.parse import urlsplit
from email.utils import parsedate_to_datetime
import datetime,calendar,urllib.request,re,json,hashlib,os,sys
from build import build
DATASET='64998de5926530ebcecc7b15';PRODUCER='646b7187b50b2a93b1ae3d45';API='https://www.data.gouv.fr/api/1/datasets/'+DATASET+'/'
BASE='https://data-pipeline-open.s3.sbg.io.cloud.ovh.net/dvf/'
GEO='https://geo.api.gouv.fr/communes?fields=nom,code'
DEPT_GEO='https://geo.api.gouv.fr/departements?fields=nom,code'
def stamp(v):return datetime.datetime.fromisoformat(v.replace('Z','+00:00'))
def describe(j):
 assert j['id']==DATASET and j['organization']['id']==PRODUCER and j['license']=='lov2','Identité/licence non conforme'
 out=[]
 for title,file,cap in [('Statistiques totales DVF','stats_whole_period.csv',45_000_000),('Statistiques mensuelles DVF','stats_dvf.csv',500_000_000)]:
  c=[r for r in j['resources'] if r['title']==title and r['url']==BASE+file and r['format']=='csv'];assert len(c)==1,'Ressource ambiguë'
  r=c[0];assert isinstance(r['filesize'],int) and 65_536<r['filesize']<=cap;stamp(r['last_modified']);out.append({k:r[k] for k in ('id','url','filesize','last_modified')})
 assert abs((stamp(out[0]['last_modified'])-stamp(out[1]['last_modified'])).total_seconds())<=600,'Éditions totales/mensuelles incohérentes'
 return {'total':out[0],'monthly':out[1]}
def receive(url,maxsize):
 assert url in (API,GEO,DEPT_GEO,BASE+'stats_whole_period.csv')
 with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'CIM Data qualification'}),timeout=55) as r:
  assert r.geturl()==url,'Redirection non qualifiée';b=r.read(maxsize+1);assert len(b)<=maxsize
 return b
def discover():
 j=json.loads(receive(API,3_000_000));return describe(j),j
def fingerprint(m):return hashlib.sha256(json.dumps(m,sort_keys=True,separators=(',',':')).encode()).hexdigest()[:24]
def changed(m,old):
 t,mm=m['total'],m['monthly'];p=old['period_proof'];assert stamp(t['last_modified'])>=stamp(old['resource_last_modified']),'Édition antérieure'
 return (t['id'],t['filesize'],t['last_modified'],mm['id'],mm['filesize'],mm['last_modified'])!=(old['resource_id'],old['source_bytes'],old['resource_last_modified'],p['monthly_resource_id'],p['monthly_source_bytes'],p['monthly_last_modified'])
def read_range(m,tail):
 total=m['filesize'];begin=total-32768 if tail else 0;end=begin+32767
 request=urllib.request.Request(m['url'],headers={'Range':f'bytes={begin}-{end}','User-Agent':'CIM Data qualification'})
 with urllib.request.urlopen(request,timeout=25) as r:
  assert r.status==206 and r.geturl()==m['url'] and r.headers.get('Content-Range')==f'bytes {begin}-{end}/{total}','Le serveur ne fournit pas la plage attendue'
  assert abs((parsedate_to_datetime(r.headers['Last-Modified'])-stamp(m['last_modified'])).total_seconds())<=2,'Édition changée'
  b=r.read(32769);assert len(b)==32768
 if not tail:assert b.startswith(b'code_geo,') and b'annee_mois' in b.split(b'\n')[0]
 # Return only month labels and hashes, never granular source rows.
 months=sorted({v.decode() for v in re.findall(rb',20\d\d-(?:0[1-9]|1[0-2]),',b)})
 return [v.strip(',') for v in months],hashlib.sha256(b).hexdigest()
def period(m,reader=read_range):
 first,fsha=reader(m,False);last,lsha=reader(m,True)
 def idx(x):return int(x[:4])*12+int(x[5:])-1
 assert len(first)==len(last)==6 and first[0][-2:] in ('01','07') and last[-1][-2:] in ('06','12')
 assert [idx(x) for x in first]==list(range(idx(first[0]),idx(first[0])+6)) and [idx(x) for x in last]==list(range(idx(last[0]),idx(last[0])+6))
 assert idx(last[-1])-idx(first[0])==59,'La fenêtre de 60 mois n’est pas démontrée'
 year=int(last[-1][:4]);month=int(last[-1][5:]);end=f'{last[-1]}-{calendar.monthrange(year,month)[1]:02d}'
 return {'start':first[0]+'-01','end':end,'monthly_resource_id':m['id'],'monthly_source_url':m['url'],'monthly_source_bytes':m['filesize'],'monthly_last_modified':m['last_modified'],'first_range_sha256':fsha,'last_range_sha256':lsha,'first_months':first,'last_months':last}
def stage(root,out):
 old=json.loads((root/'dvf-official/index.json').read_text());m,meta=discover();fp=fingerprint(m);expected=os.environ.get('CIM_DVF_OFFICIAL_FINGERPRINT');assert not expected or expected==fp
 if not changed(m,old):print('AUCUN SIGNAL DVF officiel ; aucune donnée téléchargée');return
 assert not out.exists();proof=period(m['monthly']);assert proof['end']>=old['period_end'],'Fenêtre antérieure'
 raw=receive(m['total']['url'],45_000_000);assert len(raw)==m['total']['filesize'];geo=receive(GEO,5_000_000);dept_geo=receive(DEPT_GEO,100_000)
 latest,_=discover();assert latest==m,'Nouvelle publication pendant la collecte'
 index=build(raw,geo,meta,out/'dvf-official',proof,dept_geo)
 manifest={'status':'CANDIDAT_NON_PUBLIE_A_QUALIFIER','fingerprint':fp,'source':m,'source_sha256':index['source_sha256'],'period_proof':proof,'count':index['count'],'qualified':index['with_at_least_one_price'],'anomalies':index['source_anomalies'],'requires_review':True};(out/'DVF_OFFICIAL_REFRESH_MANIFEST.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2));print(json.dumps(manifest,ensure_ascii=False))
if __name__=='__main__':
 if sys.argv[1]=='--check':
  old=json.loads((Path(sys.argv[2])/'dvf-official/index.json').read_text());m,_=discover();different=changed(m,old);fp=fingerprint(m);print(json.dumps({'source':m,'changed':different,'fingerprint':fp},ensure_ascii=False))
  if os.environ.get('GITHUB_OUTPUT'):
   with open(os.environ['GITHUB_OUTPUT'],'a') as f:f.write(f'changed={str(different).lower()}\nfingerprint={fp}\n')
 else:stage(Path(sys.argv[1]),Path(sys.argv[2]))
