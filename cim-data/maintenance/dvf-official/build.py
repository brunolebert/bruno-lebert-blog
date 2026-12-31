"""Current commune-level official 10-semester aggregates, never section/transaction-level.
No price under 30 sales, no historical/obsolete commune code exposed.
Usage: build.py STATS_CSV CURRENT_COMMUNES_JSON DATA_GOUV_METADATA OUTPUT_DIR PERIOD_PROOF_JSON
"""
from pathlib import Path
import csv,io,re,json,hashlib,collections,sys
def sha(x):return hashlib.sha256(x).hexdigest()
def js(x):return json.dumps(x,ensure_ascii=False,separators=(',',':')).encode()
def valid_code(x):return re.fullmatch(r'(?:[0-9]{5}|2[AB][0-9]{3})',x)!=None
def dep(code):return code[:3] if code.startswith(('97','98')) else code[:2]
def kind(r,t):
 n,mean,median=[r[f'{field}_whole_{t}'] for field in ('nb_ventes','moy_prix_m2','med_prix_m2')]
 if not n:
  assert not mean and not median;return [None,None,None,None]
 assert n.isdigit() and int(n)>0 and mean.isdigit() and median.isdigit()
 n,mean,median=map(int,(n,mean,median));anomaly=mean>100000 or median>100000
 # Do not expose a price below the program's threshold, or a zero rounded price.
 return [n,mean if n>=30 and 0<mean<=100000 else None,median if n>=30 and 0<median<=100000 else None,'prix_source_hors_borne' if anomaly else None]
def departments(rows,nation,names,edition,start,end,rid):
 assert len(rows)==len(names)==101 and set(rows)==set(names) and nation['echelle_geo']=='nation'
 assert all(re.fullmatch(r'(?:[0-9]{2,3}|2[AB])',k) and v for k,v in names.items())
 def vals(r):return [kind(r,'appartement')[:3],kind(r,'maison')[:3]]
 return {'schema':'cim-dvf-departements-1','edition':edition,'period_start':start,'period_end':end,'source':'https://www.data.gouv.fr/datasets/statistiques-dvf','resource_id':rid,'threshold':30,'license':'Licence Ouverte / Open Licence 2.0','national':vals(nation),'rows':{k:[names[k],*vals(rows[k])] for k in sorted(rows)},'fields':['nom département','appartement[nombre,moyenne,mediane]','maison[nombre,moyenne,mediane]']}
def build(raw,geo_raw,meta,out,proof,dept_geo=None):
 assert meta['id']=='64998de5926530ebcecc7b15' and meta['license']=='lov2' and meta['organization']['name']=='data.gouv.fr'
 src=[r for r in meta['resources'] if r['title']=='Statistiques totales DVF' and r['url']=='https://data-pipeline-open.s3.sbg.io.cloud.ovh.net/dvf/stats_whole_period.csv'];assert len(src)==1 and src[0]['filesize']==len(raw)
 rsrc=src[0];edition=rsrc['last_modified'][:10];assert re.fullmatch(r'20\d{2}-\d{2}-\d{2}',edition)
 assert proof['monthly_source_url']=='https://data-pipeline-open.s3.sbg.io.cloud.ovh.net/dvf/stats_dvf.csv' and all(re.fullmatch(r'[a-f0-9]{64}',proof[k]) for k in ('first_range_sha256','last_range_sha256'))
 monthly=[r for r in meta['resources'] if r['title']=='Statistiques mensuelles DVF' and r['url']==proof['monthly_source_url']];assert len(monthly)==1 and (monthly[0]['id'],monthly[0]['filesize'],monthly[0]['last_modified'])==(proof['monthly_resource_id'],proof['monthly_source_bytes'],proof['monthly_last_modified'])
 start,end=proof['start'],proof['end'];assert re.fullmatch(r'20\d{2}-(?:01|07)-01',start) and re.fullmatch(r'20\d{2}-(?:06-30|12-31)',end) and start<end
 geolist=json.loads(geo_raw);current={r['code']:r['nom'] for r in geolist};assert len(current)==len(geolist) and all(valid_code(k) and isinstance(v,str) and v for k,v in current.items())
 parts=collections.defaultdict(dict);seen=set();counts=collections.Counter();deptrows={};nation=None
 for r in csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))):
  if dept_geo is not None and r['echelle_geo']=='departement':
   c=r['code_geo'];assert c not in deptrows;deptrows[c]=r
  if dept_geo is not None and r['echelle_geo']=='nation':
   assert nation is None;nation=r
  if r['echelle_geo']!='commune':continue
  code=r['code_geo'];assert valid_code(code) and code not in seen;seen.add(code)
  if code not in current:continue
  a,h=kind(r,'appartement'),kind(r,'maison')
  # Source row blank for a type is missing, never zero.
  aok=a[2] is not None;hok=h[2] is not None
  counts['source_anomalies']+=bool(a[3])+bool(h[3]);counts['with_apartment_price']+=aok;counts['with_house_price']+=hok;counts['with_at_least_one_price']+=aok or hok;counts['with_both_prices']+=aok and hok
  if code.startswith(('57','67','68','976')):assert a==[None,None,None,None] and h==[None,None,None,None]
  parts[dep(code)][code]=[current[code],a,h]
 assert sum(map(len,parts.values()))==len(seen&set(current))
 assert not out.exists() or not any(out.iterdir());out.mkdir(parents=True,exist_ok=True)
 catalogue={}
 for d,rows in sorted(parts.items()):
  data=js({'schema':'cim-dvf-official-group-1','edition':edition,'rows':{k:rows[k] for k in sorted(rows)}});(out/(d+'.json')).write_bytes(data);catalogue[d]={'count':len(rows),'sha256':sha(data),'bytes':len(data)}
 index={'schema':'cim-dvf-official-index-1','edition':edition,'period_start':start,'period_end':end,'period_proof':proof,'source':'https://www.data.gouv.fr/datasets/statistiques-dvf','resource_url':rsrc['url'],'resource_id':rsrc['id'],'resource_last_modified':rsrc['last_modified'],'source_sha256':sha(raw),'source_bytes':len(raw),'license':'Licence Ouverte / Open Licence 2.0','cog_source':'https://geo.api.gouv.fr/communes?fields=nom,code','cog_sha256':sha(geo_raw),'cog_count':len(current),'source_commune_codes':len(seen),'historical_or_noncurrent_codes_excluded':len(seen-set(current)),'current_without_source_row':len(set(current)-seen),'count':sum(map(len,parts.values())),**counts,'parts':catalogue,'threshold':30,'fields':['commune','appartement[nombre,moyenne,mediane,anomalie]','maison[nombre,moyenne,mediane,anomalie]'],'method':'data.gouv.fr / DGFiP : mutations monobien hors dépendance, ventes, VEFA et adjudications, source annonce prix/m² <=100000, mais quelques prix hors borne sont présents ; CIM masque les valeurs non qualifiées. Méthode et période distinctes des statistiques CIM semestrielles. Aucun prix sous 30 transactions, aucune transaction ou section individuelle.'}
 if dept_geo is not None:
  current_deps=json.loads(dept_geo);names={r['code']:r['nom'] for r in current_deps};assert len(names)==len(current_deps)==101
  (out/'departements.json').write_bytes(js(departments(deptrows,nation,names,edition,start,end,rsrc['id'])))
 (out/'index.json').write_bytes(js(index));return index
if __name__=='__main__':
 result=build(Path(sys.argv[1]).read_bytes(),Path(sys.argv[2]).read_bytes(),json.loads(Path(sys.argv[3]).read_text()),Path(sys.argv[4]),json.loads(Path(sys.argv[5]).read_text()));print(json.dumps({k:v for k,v in result.items() if k!='parts'},ensure_ascii=False))
