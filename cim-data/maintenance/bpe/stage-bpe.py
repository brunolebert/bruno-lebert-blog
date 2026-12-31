"""Read official Insee edition; when newer, produce a filtered candidate in isolation.
Never writes the live catalog, never stores raw inputs outside the temp directory.
"""
from pathlib import Path
import tempfile,subprocess,sys,os,json,gzip,hashlib,collections,urllib.request,importlib.util,math,re,time
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('bpe_discovery',HERE/'discover-bpe.py');discovery=importlib.util.module_from_spec(spec);spec.loader.exec_module(discovery)
def download(url,path,limit):
 assert discovery.allowed(url)
 req=urllib.request.Request(url,headers={'User-Agent':'CIM Data (public source qualification)'})
 h=hashlib.sha256();n=0
 with urllib.request.urlopen(req,timeout=60) as r, path.open('wb') as f:
  assert discovery.allowed(r.geturl()),'unexpected redirect'
  while True:
   chunk=r.read(1024*1024)
   if not chunk:break
   n+=len(chunk);assert n<=limit,'source exceeds bound';h.update(chunk);f.write(chunk)
 assert n>1024,'source empty or error'
 return {'bytes':n,'sha256':h.hexdigest()}
def date(edition):
 y,m,r=edition.split('-');return (int(y),int(r),int(m))
def validate(out,old):
 cat=json.loads((out/'catalogue.json').read_text());assert cat['schema']=='cim-bpe-catalogue-1'
 assert set(cat['scope_codes'])==set(old['scope_codes']),'territory scope changed'
 counts=collections.Counter();categories=collections.Counter();files=set()
 for code,meta in cat['territoires'].items():assert code in cat['scope_codes'];files.add(meta['file'])
 for name in sorted(files):
  assert Path(name).name==name and name.endswith('.json.gz');g=json.loads(gzip.decompress((out/name).read_bytes()));assert g['schema']=='cim-bpe-group-1' and g['edition']==cat['edition']
  for code,rows in g['territoires'].items():
   assert code in cat['territoires'] and cat['territoires'][code]['file']==name and code not in counts
   local=collections.Counter()
   for row in rows:
    assert len(row)==4;typ,x,y,name_public=row;assert typ in cat['types'] and isinstance(name_public,str) and len(name_public)<=120
    assert isinstance(x,(int,float)) and isinstance(y,(int,float)) and math.isfinite(x) and math.isfinite(y)
    category=cat['types'][typ]['category'];assert category in {'public','securite','ecoles','hopitaux','transports','culture','commerces','sante','sports','veterinaires'}
    if category not in {'public','securite','ecoles','hopitaux','transports','culture'}:assert not name_public,'individual name unexpectedly present'
    b=cat['territoires'][code]['bbox'];assert b[0]-.00201<=x<=b[2]+.00201 and b[1]-.00201<=y<=b[3]+.00201
    local[category]+=1;categories[category]+=1
   assert local==cat['territoires'][code]['categories'] and len(rows)==cat['territoires'][code]['count'];counts[code]=len(rows)
 assert sum(counts.values())==cat['counts']['published_markers'] and categories==cat['by_category'] and set(counts)==set(cat['territoires']);assert {p.name for p in out.glob('*.gz')}==files
 changes={k:cat['by_category'].get(k,0)-old['by_category'].get(k,0) for k in set(cat['by_category'])|set(old['by_category'])}
 alert=abs(cat['counts']['published_markers']-old['counts']['published_markers'])>old['counts']['published_markers']*.25 or set(old['territoires'])-set(cat['territoires'])
 return cat,{'territories':len(counts),'points':sum(counts.values()),'shards':len(files),'category_delta':changes,'requires_review':bool(alert)}
def stage(root,output,force=False):
 old=json.loads((root/'bpe/catalogue.json').read_text());m=discovery.fetch();now=date(m['edition']);installed=date(old['edition'])
 print(json.dumps({'official':m,'installed':old['edition']},ensure_ascii=False))
 expected=os.environ.get('CIM_BPE_EXPECTED_EDITION')
 if expected and m['edition']!=expected:raise SystemExit('Official edition changed during staging; retry on next scheduled check')
 if now<installed:raise SystemExit('Official edition appears older; no replacement')
 if now==installed and not force:print('AUCUN SIGNAL BPE : édition mensuelle identique ; pas de téléchargement massif.');return
 assert not output.exists(),'candidate output already exists; preserve it';output.mkdir(parents=True)
 national=(root/'bpe/index-spatial.json').exists();old_full=old;scope=None;packer=None;previous_files=set()
 if national:
  spec=importlib.util.spec_from_file_location('bpe_pack_national',HERE/'pack-national.py');packer=importlib.util.module_from_spec(spec);spec.loader.exec_module(packer)
  index=json.loads((root/'bpe/index-spatial.json').read_text());assert index['schema']=='cim-bpe-index-2' and index['edition']==old['edition']
  scope=packer.load_scope(root/'bpe',index);old_full=packer.flatten(root/'bpe',index);previous_files=set(index['groups'])
  runtime=json.loads((root/'runtime/territoires-navigation.json').read_text());national_codes={r['code'] for r in scope['territoires']};assert {r['code'] for r in runtime['territoires']}<=national_codes,'new geographical references require a separately qualified scope update'
 with tempfile.TemporaryDirectory(prefix='cim-bpe-source-') as tmp:
  t=Path(tmp);parquet=download(m['parquet'],t/'BPE.parquet',250*1024**2);types=download(m['types'],t/'types.csv',8*1024**2)
  nav=packer.compact(scope) if national else (root/'runtime/territoires-navigation.json').read_bytes();(t/'territoires-navigation.json').write_bytes(nav)
  if now==installed and parquet['sha256']!=old['source_sha256']:print('WARNING SHA differs although displayed edition unchanged; qualification required')
  full_output=t/'sanitized' if national else output
  subprocess.run([sys.executable,str(HERE/'build-parameterized.py'),str(t),str(full_output)],env={**os.environ,'CIM_BPE_EDITION':m['edition']},check=True)
  cat,verification=validate(full_output/'bpe',old_full);assert cat['source_sha256']==parquet['sha256'] and cat['edition']==m['edition']
  if national:
   idx=packer.pack(full_output/'bpe',scope,root/'bpe/catalogue.json',output/'bpe');flat=packer.flatten(output/'bpe',idx)
   assert flat==cat,'packed national catalogue does not match the qualified extraction';assert idx['scope_sha256']==index['scope_sha256']
   verification['scope_sha256']=idx['scope_sha256'];verification['obsolete_group_files']=sorted(previous_files-set(idx['groups']));verification['index_bytes']=(output/'bpe/index-spatial.json').stat().st_size
 # Build manifest records only source hashes and counts; raw source was removed with tempdir.
 manifest={'status':'CANDIDAT_NON_PUBLIE_A_QUALIFIER','source':m,'parquet':parquet,'types':types,'verification':verification,'published_catalogue_previous':old['edition'],'national_scope':national}
 (output/'BPE_REFRESH_MANIFEST.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2));print(json.dumps(manifest,ensure_ascii=False))
if __name__=='__main__':
 if len(sys.argv)<3:raise SystemExit('Usage: stage-bpe.py INPUT_CIM_DATA OUTPUT_TMP_CANDIDATE [--force]')
 stage(Path(sys.argv[1]).resolve(),Path(sys.argv[2]).resolve(),'--force' in sys.argv[3:])

