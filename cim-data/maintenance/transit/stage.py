"""Inspect source metadata; build bounded, isolated, review-only artifacts when due."""
from pathlib import Path
from datetime import date,datetime,timedelta,timezone
import hashlib,json,os,sys,urllib.request,urllib.parse,tempfile
from build import pack
PAN='https://transport.data.gouv.fr/api/datasets'
PARIS='https://data.iledefrance-mobilites.fr/api/explore/v2.1/catalog/datasets/zones-d-arrets'
LYON='https://www.data.gouv.fr/api/1/datasets/'
LYON_URL='https://data.grandlyon.com/geoserver/sytral/ows?SERVICE=WFS&VERSION=2.0.0&request=GetFeature&typename=sytral:tcl_sytral.tclarret&outputFormat=application/json&SRSNAME=EPSG:4326'
def stamp(t):return datetime.fromisoformat(t.replace('Z','+00:00'))
def jsonbytes(j):return json.dumps(j,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()
def fp(x):return hashlib.sha256(jsonbytes(x)).hexdigest()[:24]
def allowed(url,hosts):
    u=urllib.parse.urlsplit(url);return u.scheme=='https' and u.hostname in hosts and not u.username and not u.password and not u.fragment
class RestrictedRedirect(urllib.request.HTTPRedirectHandler):
    def __init__(self,hosts):super().__init__();self.hosts=hosts
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        if not allowed(newurl,self.hosts):raise ValueError('redirect host outside registry')
        return super().redirect_request(req,fp,code,msg,headers,newurl)
def receive(url,limit,hosts):
    assert allowed(url,hosts),'unqualified source URL'
    opener=urllib.request.build_opener(RestrictedRedirect(hosts))
    with opener.open(urllib.request.Request(url,headers={'User-Agent':'CIM Data qualification transport'}),timeout=55) as r:
        assert allowed(r.geturl(),hosts)
        b=r.read(limit+1);assert len(b)<=limit,'source size cap'
        return b
def metadata(desc,pan):
    kind=desc['kind']
    if kind in ('gtfs','netex'):
        matches=[(x,r) for x in pan for r in x['resources'] if r['id']==desc['resource_id']]
        assert len(matches)==1,'resource missing or ambiguous'
        x,r=matches[0]
        assert x['datagouv_id']==desc['dataset'] and x['publisher']['id']==desc['producer_id'] and x['licence']==desc['licence'],'source identity/licence changed'
        assert r['datagouv_id']==desc['resource_uuid'] and r['format']==desc['format'] and r['is_available'],'resource identity or availability changed'
        u=urllib.parse.urlsplit(r['original_url']);assert u.scheme=='https' and u.hostname==desc['download_host'],'source host changed'
        url=r['url'];assert url in (f'https://transport.data.gouv.fr/resources/{r["id"]}/download',LYON+'r/'+r['datagouv_id']),'resource entry changed'
        stamp(r['updated'])
        return {'version':r['updated'],'url':url,'hosts':sorted(set(['transport.data.gouv.fr','www.data.gouv.fr','static.data.gouv.fr',desc['download_host']]))}
    if kind=='paris-ods':
        host={'data.iledefrance-mobilites.fr'};j=json.loads(receive(PARIS,1_000_000,host));d=j['metas']['default']
        assert j['dataset_id']==desc['source_id'] and d['publisher']==desc['publisher'] and d['license']=='Licence Ouverte v2.0 (Etalab)'
        stamp(d['data_processed']);return {'version':d['data_processed'],'url':PARIS+'/exports/csv?use_labels=false&delimiter=%3B','hosts':sorted(host),'rows':d['records_count']}
    if kind=='lyon-geojson':
        j=json.loads(receive(LYON+desc['dataset']+'/',3_000_000,{'www.data.gouv.fr'}));assert j['id']==desc['dataset'] and j['organization']['id']==desc['producer_id'] and j['license']==desc['licence']
        rs=[x for x in j['resources'] if x['id']==desc['resource_uuid'] and x['format']=='geojson'];assert len(rs)==1 and rs[0]['url']==LYON_URL
        stamp(rs[0]['last_modified']);return {'version':rs[0]['last_modified'],'url':LYON_URL,'hosts':['data.grandlyon.com']}
    raise ValueError('unknown source kind')
def due(m,latest,day):
    q=date.fromisoformat(m['qualified_on']);age=(day-q).days;assert age>=0,'qualification from future'
    assert stamp(latest['version'])>=stamp(m['source_version']),'source metadata older than installed'
    if m['basis']=='planning_14_days':
        left=(date.fromisoformat(m['valid_to'])-day).days
        return left<=3 or (age>=7 and latest['version']!=m['source_version'])
    # Geographic data are slow-changing; weekly check even if a publisher does not update metadata.
    return age>=7 and (latest['version']!=m['source_version'] or age>=14)
def discover(root,day):
    reg=json.loads((root/'maintenance/transit/sources.json').read_text());assert reg['schema']=='cim-transit-sources-1'
    indexes={d:json.loads((root/d/'index.json').read_text()) for d in ['transit-lo','transit-odbl']}
    assert set(reg['sources'])=={k for i in indexes.values() for k in i['sources']}
    pan=json.loads(receive(PAN,5_000_000,{'transport.data.gouv.fr'}));assert isinstance(pan,list) and 600<=len(pan)<=1500
    due_rows=[];errors={};all_meta={}
    for k,d in reg['sources'].items():
        old=indexes[d['directory']]['sources'][k]
        try:
            latest=metadata(d,pan);all_meta[k]=latest
            if due(old,latest,day):due_rows.append({'key':k,'version':latest['version'],'valid_to':old.get('valid_to'),'qualified_on':old['qualified_on']})
        except Exception as e:errors[k]=str(e)
    due_rows.sort(key=lambda x:(x['valid_to'] or '9999-12-31',x['qualified_on'],x['key']))
    # Only the oldest four at a time; subsequent rounds process more after qualification.
    return reg,indexes,all_meta,due_rows[:4],errors,len(due_rows)
def signature(due_rows,day):return fp({'date':str(day),'due':due_rows})
def stage(root,out,day):
    reg,indexes,latest,rows,errors,total=discover(root,day);sig=signature(rows,day)
    expect=os.environ.get('CIM_TRANSIT_FINGERPRINT');assert not expect or expect==sig,'source list changed during qualification'
    if not rows:
        print(json.dumps({'status':'NO_CANDIDATE','source_errors':errors}));return
    assert not out.exists();out.mkdir(parents=True)
    manifest={'status':'CANDIDAT_NON_PUBLIE_A_QUALIFIER','fingerprint':sig,'day':str(day),'pending_total':total,'source_errors':errors,'candidates':{},'failed':{}}
    changed=set();provisional={}
    with tempfile.TemporaryDirectory() as td:
        for x in rows:
            k=x['key'];d=reg['sources'][k];folder=d['directory'];old=indexes[folder]['sources'][k];m=latest[k]
            try:
                raw=receive(m['url'],d['max_bytes'],set(m['hosts']));p=Path(td)/k;p.write_bytes(raw)
                b,new,proof=pack(p,k,d,day,old)
                if m.get('rows') is not None:assert proof['source_stops']==m['rows'],'published record count mismatch'
                stampval=proof.get('source_date',m['version']);new['date']=stampval;new['source_version']=m['version']
                provisional[k]=(b,new,proof)
            except Exception as e:manifest['failed'][k]=str(e)
        # One metadata snapshot for all PAN sources, not repeated for each download.
        try:
            pan2=json.loads(receive(PAN,5_000_000,{'transport.data.gouv.fr'})) if any(reg['sources'][k]['kind'] in ('gtfs','netex') for k in provisional) else []
        except Exception:
            pan2=None
        for k,(b,new,proof) in provisional.items():
            d=reg['sources'][k];folder=d['directory'];old=indexes[folder]['sources'][k];m=latest[k]
            try:
                assert metadata(d,pan2)==m,'source changed during download/pack'
                output=out/folder;output.mkdir(exist_ok=True);(output/(k+'.json.gz')).write_bytes(b);indexes[folder]['sources'][k]=new;changed.add(folder)
                manifest['candidates'][k]={'old_sha256':old['sha256'],'new_sha256':new['sha256'],'source_sha256':new['sha256_source'],'old_rows':old['rows'],'rows':new['rows'],'proof':proof,'version':m['version'],'qualified_on':str(day),'directory':folder}
            except Exception as e:manifest['failed'][k]=str(e)
    for folder in changed:(out/folder/'index.json').write_bytes(jsonbytes(indexes[folder]))
    if 'transit-lo' in changed:
        readme=['# Référentiels de mobilité sous Licence Ouverte','Données de sources publiques. Arrêts ayant au moins un service prévu dans la fenêtre indiquée ou points d’un référentiel géographique. Pas d’horaire du jour ni de garantie de desserte. Les bases ODbL sont séparées. Licence Ouverte : https://www.etalab.gouv.fr/licence-ouverte-open-licence/.']
        for k,m in indexes['transit-lo']['sources'].items():
            readme.extend([f'\n## {m["name"]}',f'Producteur : {m["publisher"]} ; licence {m["licence"]}.','Source : '+m['source'],f'Fichier : {k}.json.gz SHA256 {m["sha256"]}; {m["rows"]} points. Date source {m["date"]}.'])
        (out/'transit-lo/README.md').write_text('\n'.join(readme)+'\n')
    if 'transit-odbl' in changed:
        readme=['# Référentiels de mobilité ODbL — candidat à qualifier','Chaque fichier .json.gz est une base dérivée indépendante ; les autres couches CIM Data sont des bases distinctes. Licence ODbL 1.0 : https://opendatacommons.org/licenses/odbl/1-0/. Sélection des arrêts avec au moins un service prévu dans la fenêtre ; aucun horaire réel.']
        for k,m in indexes['transit-odbl']['sources'].items():
            readme.extend([f'\n## {m["name"]}',m['attribution'],'Source : '+m['source'],f'Fichier dérivé : {k}.json.gz, SHA256 {m["sha256"]}; {m["rows"]} points. Fenêtre {m["valid_from"]}–{m["valid_to"]}.'])
        (out/'transit-odbl/README.md').write_text('\n'.join(readme)+'\n')
    (out/'TRANSIT_REFRESH_MANIFEST.json').write_bytes(jsonbytes(manifest));print(json.dumps(manifest,ensure_ascii=False))
if __name__=='__main__':
    day=date.today()
    if sys.argv[1]=='--check':
        _,_,_,rows,err,total=discover(Path(sys.argv[2]),day);sig=signature(rows,day)
        print(json.dumps({'changed':bool(rows),'pending_total':total,'due':rows,'errors':err,'fingerprint':sig},ensure_ascii=False))
        if err:print('::warning::'+str(len(err))+' sources de transport à vérifier ; données installées préservées.')
        if os.environ.get('GITHUB_OUTPUT'):
            with open(os.environ['GITHUB_OUTPUT'],'a') as f:f.write(f'changed={str(bool(rows)).lower()}\nfingerprint={sig}\n')
    else:stage(Path(sys.argv[1]),Path(sys.argv[2]),day)
