#!/usr/bin/env python3
"""Lossless compression of referenced cadastral JSON shards in an isolated checkout.
No geographic simplification or recalculation. Default mode is read-only.
"""
import argparse,copy,gzip,hashlib,json,sys
from pathlib import Path

def sha(b):return hashlib.sha256(b).hexdigest()
def raw_bytes(p):
 b=p.read_bytes();return gzip.decompress(b) if p.name.endswith('.gz') else b

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--root',default='cim-data');ap.add_argument('--apply',action='store_true');ap.add_argument('--source-sha',default='');a=ap.parse_args()
 root=Path(a.root);cad=root/'runtime/cadastre';cat=json.loads((root/'runtime/cadastre-catalogue.v1.json').read_text());units=cat['units'];assert units
 indexes=sorted(p for p in cad.glob('*/index.json'))+sorted(p for p in cad.glob('*/_index.json'))
 assert indexes and set(p.parent.name for p in indexes)==set(units),'unit/index coverage mismatch'
 meta={};objects={};compress={};allrefs=set();legacy=[];total_before=total_after=0
 for p in indexes:
  old=json.loads(p.read_bytes());new=copy.deepcopy(old);code=p.parent.name
  assert old['code']==code and isinstance(old['shards'],list),str(p)
  index_count=0
  for i,s in enumerate(old['shards']):
   assert isinstance(s,dict),f'bad shard descriptor {p}:{i}'
   f=s.get('file') or f'part-{i:05d}.json';assert Path(f).name==f and f.startswith('part-') and f.endswith(('.json','.json.gz')),f
   src=p.parent/f;assert src.is_file(),f'missing shard {src}'
   allrefs.add(src)
   if src not in objects:
    raw=raw_bytes(src);obj=json.loads(raw);assert isinstance(obj.get('fields'),list) and isinstance(obj.get('rows'),list),str(src)
    assert 'geometry_geojson' in obj['fields'] and 'idu' in obj['fields'],str(src)
    objects[src]=(len(obj['rows']),sha(raw))
    if f.endswith('.json'):
     dst=src.with_suffix('.json.gz');z=gzip.compress(raw,compresslevel=9,mtime=0);assert gzip.decompress(z)==raw
     if dst.exists():assert raw_bytes(dst)==raw,f'compression target collision {dst}'
     compress[src]=(dst,z,len(raw),sha(raw));total_before+=len(raw);total_after+=len(z)
   cnt,digest=objects[src];index_count+=cnt
   if s.get('count') is not None:assert int(s['count'])==cnt,f'count mismatch {src}'
   if src in compress:new['shards'][i]['file']=compress[src][0].name
  if isinstance(old.get('rows'),int) and old['rows']!=index_count:legacy.append({'index':str(p.relative_to(root)),'advertised':old['rows'],'observed':index_count})
  # Prove descriptor fields except filename are preserved byte-semantically.
  for x,y in zip(old['shards'],new['shards']):assert {k:v for k,v in x.items() if k!='file'}=={k:v for k,v in y.items() if k!='file'}
  assert {k:v for k,v in old.items() if k!='shards'}=={k:v for k,v in new.items() if k!='shards'}
  meta[p]=(old,new)
 unreferenced=sorted(p for p in cad.glob('*/part-*.json') if p not in allrefs)
 manifest={'schema':'cim-cadastre-lossless-1','source_sha':a.source_sha,'units':len(units),'indexes':len(indexes),'checked_shards':len(objects),'converted_shards':len(compress),'source_bytes':total_before,'gzip_bytes':total_after,'saved_bytes':total_before-total_after,'unreferenced_raw_preserved':[str(p.relative_to(root)) for p in unreferenced],'existing_index_count_reservations':legacy,'files':[{'source':str(src.relative_to(root)),'target':str(dst.relative_to(root)),'source_bytes':n,'gzip_bytes':len(z),'uncompressed_sha256':digest,'compressed_sha256':sha(z)} for src,(dst,z,n,digest) in compress.items()]}
 summary={k:v for k,v in manifest.items() if k!='files'};print(json.dumps(summary,ensure_ascii=False,indent=2),flush=True)
 if legacy:raise AssertionError('Indices avec total incohérent : vérifier avant transformation.')
 if not a.apply:return
 assert compress,'nothing to compress'
 # Writes only in candidate checkout; every prior raw blob remains in Git history.
 for src,(dst,z,n,digest) in compress.items():
  dst.write_bytes(z);assert sha(raw_bytes(dst))==digest,str(dst)
  src.unlink()
 for p,(old,new) in meta.items():
  if old!=new:p.write_text(json.dumps(new,ensure_ascii=False,separators=(',',':'))+'\n')
 for p,(old,new) in meta.items():
  saved=json.loads(p.read_bytes());assert saved==new,str(p)
  for i,s in enumerate(saved['shards']):
   f=s.get('file') or f'part-{i:05d}.json';target=p.parent/f;assert target.is_file(),str(target)
 for src,(dst,z,n,digest) in compress.items():assert not src.exists() and sha(raw_bytes(dst))==digest
 for p in unreferenced:assert p.is_file()
 out=root/'maintenance/quality/cadastre-compression-manifest.json.gz';out.write_bytes(gzip.compress(json.dumps(manifest,ensure_ascii=False,separators=(',',':')).encode(),mtime=0))
 print('PROOF: every converted gzip decompresses to original exact SHA256; indexes and legacy unreferenced files preserved.',flush=True)
if __name__=='__main__':main()
