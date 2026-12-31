"""Pack qualified national BPE without a monolithic web catalogue.
The legacy catalogue is kept as a compatibility view over the same files.
No point is copied into a second data set. Geographical scope is an offline
maintenance input, never downloaded by the map.
"""
from pathlib import Path
import collections, gzip, hashlib, json, math, sys

def compact(o):return json.dumps(o,ensure_ascii=False,separators=(',',':')).encode('utf-8')
def sha(b):return hashlib.sha256(b).hexdigest()
def union(bounds):return [min(b[0] for b in bounds),min(b[1] for b in bounds),max(b[2] for b in bounds),max(b[3] for b in bounds)]
def valid_bbox(b):return len(b)==4 and all(isinstance(x,(int,float)) and math.isfinite(x) for x in b) and -180<=b[0]<=b[2]<=180 and -90<=b[1]<=b[3]<=90

def load_scope(root,index):
    scope=[]
    for f in index['scope_files']:
        name=f['file'];assert name.startswith('scope-national/') and name.split('/')[-1].endswith('.json.gz') and len(name.split('/'))==2
        raw=(root/name).read_bytes();assert sha(raw)==f['sha256'];v=json.loads(gzip.decompress(raw));assert len(v)==f['count'];scope.extend(v)
    assert sha(compact(scope))==index['scope_sha256'] and len(scope)==index['scope_count'] and len({r[0] for r in scope})==len(scope)
    assert all(len(r)==5 and valid_bbox(r[1:]) for r in scope)
    return {'territoires':[{'code':r[0],'emprise':r[1:]} for r in scope],**({'provenance':index['scope_provenance']} if 'scope_provenance' in index else {})}

def pack(full,scope,legacy,output):
    full=Path(full);output=Path(output);assert full.resolve()!=output.resolve();assert not output.exists();output.mkdir(parents=True)
    cat=json.loads((full/'catalogue.json').read_text());assert cat['schema']=='cim-bpe-catalogue-1'
    prior_raw=Path(legacy).read_bytes();prior=json.loads(prior_raw);legacy_codes=set(prior['scope_codes'])
    nav={a['code']:a['emprise'] for a in scope['territoires']};assert set(nav)==set(cat['scope_codes']) and legacy_codes<=set(nav)
    assert all(valid_bbox(b) for b in nav.values())
    group_meta=collections.defaultdict(dict)
    for c,m in cat['territoires'].items():
        assert m['bbox']==nav[c] and m['count']>0
        name=m['file'];assert Path(name).name==name and name.endswith('.json.gz');group_meta[name][c]={k:m[k] for k in ['bbox','count','categories']}
    groups={};total=0
    for name,meta in sorted(group_meta.items()):
        g=json.loads(gzip.decompress((full/name).read_bytes()));assert g['schema']=='cim-bpe-group-1' and g['edition']==cat['edition']
        assert set(g['territoires'])==set(meta)
        n=sum(m['count'] for m in meta.values());assert all(len(g['territoires'][c])==m['count'] for c,m in meta.items())
        # Preserve the row structure for earlier versions of the map.
        g['meta']=meta;raw=gzip.compress(compact(g),compresslevel=9,mtime=0);(output/name).write_bytes(raw)
        groups[name]={'bbox':union([m['bbox'] for m in meta.values()]),'territories':len(meta),'points':n,'sha256':sha(raw),'bytes':len(raw)};total+=n
    assert total==cat['counts']['published_markers']
    # Compatibility metadata only for the old scope. On an unchanged edition, keep the exact historical catalogue if its entries still match.
    legacy_entries={c:m for c,m in cat['territoires'].items() if c in legacy_codes}
    if prior['edition']==cat['edition'] and prior.get('source_sha256')==cat['source_sha256'] and legacy_entries==prior['territoires'] and prior['types']==cat['types']:
        (output/'catalogue.json').write_bytes(prior_raw)
    else:
        lc={k:v for k,v in cat.items() if k not in ('scope_codes','territoires','counts','by_category')};lc['scope_codes']=sorted(legacy_codes);lc['territoires']=legacy_entries
        lc['counts']={'source_rows':cat['counts']['source_rows'],'published_markers':sum(m['count'] for m in legacy_entries.values())};tot=collections.Counter();[tot.update(m['categories']) for m in legacy_entries.values()];lc['by_category']=dict(tot)
        (output/'catalogue.json').write_bytes(compact(lc))
    # Compact reproducible scope for the next source edition. Scope is never loaded in browser.
    scope_rows=[[c,*nav[c]] for c in sorted(nav)];scope_files=[];(output/'scope-national').mkdir()
    for offset in range(0,len(scope_rows),2000):
        subset=scope_rows[offset:offset+2000];name=f'scope-national/{offset//2000:02d}.json.gz';raw=gzip.compress(compact(subset),compresslevel=9,mtime=0);(output/name).write_bytes(raw);scope_files.append({'file':name,'count':len(subset),'sha256':sha(raw)})
    index={k:cat[k] for k in ['edition','source','licence','reference','source_sha256','types','counts','by_category','limitations']};index.update({'schema':'cim-bpe-index-2','groups':groups,'scope_count':len(scope_rows),'scope_sha256':sha(compact(scope_rows)),'scope_files':scope_files,'territory_count':len(cat['territoires']),'legacy_count':len(legacy_entries),'legacy_sha256':sha((output/'catalogue.json').read_bytes())})
    if 'provenance' in scope:index['scope_provenance']=scope['provenance']
    (output/'index-spatial.json').write_bytes(compact(index));assert load_scope(output,index)=={'territoires':[{'code':r[0],'emprise':r[1:]} for r in scope_rows],**({'provenance':scope['provenance']} if 'provenance' in scope else {})}
    return index

def flatten(root,index):
    """Reconstruct maintenance-only catalogue from the one published dataset."""
    cat={k:index[k] for k in ['edition','source','licence','reference','source_sha256','types','counts','by_category','limitations']};cat['schema']='cim-bpe-catalogue-1';scope=load_scope(root,index);cat['scope_codes']=[r['code'] for r in scope['territoires']];cat['territoires']={}
    for file,m in index['groups'].items():
        assert Path(file).name==file and file.endswith('.json.gz')
        raw=(root/file).read_bytes();assert sha(raw)==m['sha256'];g=json.loads(gzip.decompress(raw));assert g['edition']==index['edition'] and g['schema']=='cim-bpe-group-1'
        assert set(g['meta'])==set(g['territoires']);assert len(g['meta'])==m['territories'];assert union([v['bbox'] for v in g['meta'].values()])==m['bbox'];assert sum(v['count'] for v in g['meta'].values())==m['points'];assert not set(g['meta'])&set(cat['territoires']);
        for c,v in g['meta'].items():cat['territoires'][c]={**v,'file':file}
    assert len(cat['territoires'])==index['territory_count'];assert sum(v['count'] for v in cat['territoires'].values())==index['counts']['published_markers']
    return cat
if __name__=='__main__':
    if len(sys.argv)!=5:raise SystemExit('Usage: pack-national.py FULL_BPE SCOPE_JSON LEGACY_CATALOGUE OUT_BPE')
    idx=pack(Path(sys.argv[1]),json.loads(Path(sys.argv[2]).read_text()),Path(sys.argv[3]),Path(sys.argv[4]));print(json.dumps({'groups':len(idx['groups']),'territories':idx['territory_count'],'points':idx['counts']['published_markers'],'scope_count':idx['scope_count'],'index_bytes':Path(sys.argv[4],'index-spatial.json').stat().st_size,'data_bytes':sum(x['bytes'] for x in idx['groups'].values())}))
