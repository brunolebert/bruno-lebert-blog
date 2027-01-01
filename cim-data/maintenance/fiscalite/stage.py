"""Check official fiscal source metadata three times daily and isolate updates, never publish."""
import datetime,gzip,hashlib,io,json,os,sys,urllib.request,urllib.parse,tempfile
from pathlib import Path
from build import build,FIELDS
from build_history import build_history
DATASET='66512b67b8c9abb821e5a98b'
API='https://www.data.gouv.fr/api/1/datasets/'+DATASET+'/'
ODS='https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/fiscalite-locale-des-particuliers'
GEO='https://geo.api.gouv.fr/communes?fields=nom,code'
SELECT='exercice,insee_com,libcom,taux_global_tfb,e12vote,e32vote,taux_plein_teom,taux_global_th,ind_majothrs,thsurtaxrstau,h12vote'
def stamp(t):return datetime.datetime.fromisoformat(t.replace('Z','+00:00'))
def receive(url,limit):
    assert url in (API,ODS,GEO) or url.startswith(ODS+'/records?') or url.startswith(ODS+'/exports/csv?')
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'CIM Data qualification fiscale','Accept-Encoding':'identity'}),timeout=55) as r:
        assert r.geturl()==url,'Redirection non qualifiée'
        enc=(r.headers.get('Content-Encoding') or 'identity').strip().lower()
        assert enc in ('identity','gzip','x-gzip'),'Encodage HTTP non qualifié'
        b=r.read(limit+1);assert len(b)<=limit,'Réponse HTTP trop grande'
    magic=b.startswith(b'\x1f\x8b')
    assert enc not in ('gzip','x-gzip') or magic,'Réponse gzip incohérente'
    if magic:
        with gzip.GzipFile(fileobj=io.BytesIO(b)) as g:
            b=g.read(limit+1)
        assert len(b)<=limit,'Réponse décompressée trop grande'
    return b
def describe(m,s,y):
    assert m['id']==DATASET and m['organization']['id']=='534fff8ea3a7292c64a77f02' and m['license']=='lov2','Identité officielle ou licence changée'
    d=s['metas']['default'];assert s['dataset_id']=='fiscalite-locale-des-particuliers' and d['publisher']=='DGFIP' and d['license']=='Licence Ouverte v2.0 (Etalab)'
    assert stamp(d['data_processed'])==stamp(m['last_modified']) and stamp(d['modified'])==stamp(d['data_processed']),'Métadonnées sources divergentes'
    assert set(SELECT.split(','))<=set(x['name'] for x in s['fields'])
    counts={int(x['exercice']):int(x['nombre']) for x in y['results']};assert len(counts)==y['total_count'] and len(counts)>=2
    latest=max(counts);assert 2025<=latest<=datetime.date.today().year and latest-1 in counts
    assert all(z in counts and 34000<=counts[z]<=37000 for z in range(latest-4,latest+1))
    return {'year':latest,'modified':m['last_modified'],'source_rows':counts[latest],'previous_source_rows':counts[latest-1]}
def discover():
    qs=urllib.parse.urlencode({'select':'exercice,count(*) as nombre','group_by':'exercice','order_by':'exercice desc','limit':20})
    return describe(json.loads(receive(API,3_000_000)),json.loads(receive(ODS,1_000_000)),json.loads(receive(ODS+'/records?'+qs,100_000)))
def changed(m,old):
    assert m['year']>=old['year'] and stamp(m['modified'])>=stamp(old['modified']),'Édition antérieure'
    return any(m[k]!=old[k] for k in m)
def fingerprint(m):return hashlib.sha256(json.dumps(m,sort_keys=True).encode()).hexdigest()[:24]
def stage(root,out):
    old=json.loads((root/'fiscalite-communes/index.json').read_text());m=discover();fp=fingerprint(m)
    assert not os.environ.get('CIM_FISCALITE_FINGERPRINT') or os.environ['CIM_FISCALITE_FINGERPRINT']==fp
    if not changed(m,old):print('AUCUN SIGNAL fiscalité : aucune donnée téléchargée');return
    assert not out.exists()
    with tempfile.TemporaryDirectory() as td:
        tmp=Path(td)
        for z in range(m['year']-4,m['year']+1):
            q=urllib.parse.urlencode({'select':SELECT,'where':f'exercice="{z}"','use_labels':'false','delimiter':';'})
            (tmp/str(z)).write_bytes(receive(ODS+'/exports/csv?'+q,5_000_000))
        (tmp/'geo').write_bytes(receive(GEO,5_000_000))
        assert discover()==m,'Source changée pendant la collecte'
        idx=build(tmp/str(m['year']),tmp/str(m['year']-1),tmp/'geo',out/'fiscalite-communes',m['year'],m['modified'])
        assert idx['source_rows']==m['source_rows'] and idx['previous_source_rows']==m['previous_source_rows']
        history=build_history({z:tmp/str(z) for z in range(m['year']-4,m['year']+1)},out/'fiscalite-historique',m['year'],m['modified'],idx['excluded_codes'])
        assert history['rows']==idx['rows'] and history['source_sha256'][str(m['year'])]==idx['source_sha256']['latest'] and history['source_sha256'][str(m['year']-1)]==idx['source_sha256']['previous']
    manifest={'status':'CANDIDAT_NON_PUBLIE_A_QUALIFIER','fingerprint':fp,'source':m,'source_sha256':idx['source_sha256'],'rows':idx['rows'],'excluded':idx['excluded_codes'],'missing_cog_codes':idx['missing_cog_codes'],'history_years':history['years'],'history_source_sha256':history['source_sha256'],'requires_review':True}
    (out/'FISCALITE_REFRESH_MANIFEST.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2));print(json.dumps(manifest,ensure_ascii=False))
if __name__=='__main__':
    if sys.argv[1]=='--check':
        old=json.loads((Path(sys.argv[2])/'fiscalite-communes/index.json').read_text());m=discover();diff=changed(m,old);fp=fingerprint(m);print(json.dumps({'source':m,'changed':diff,'fingerprint':fp}))
        if os.environ.get('GITHUB_OUTPUT'):
            with open(os.environ['GITHUB_OUTPUT'],'a') as f:f.write(f'changed={str(diff).lower()}\nfingerprint={fp}\n')
    else:stage(Path(sys.argv[1]),Path(sys.argv[2]))
