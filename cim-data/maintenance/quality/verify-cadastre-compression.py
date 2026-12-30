#!/usr/bin/env python3
import gzip,hashlib,json
from pathlib import Path
root=Path('cim-data');m=root/'maintenance/quality/cadastre-compression-manifest.json.gz'
if not m.exists():print('No compression manifest for this candidate');raise SystemExit(0)
d=json.loads(gzip.decompress(m.read_bytes()));assert d['schema']=='cim-cadastre-lossless-1';refs=set()
for p in (root/'runtime/cadastre').glob('*/index.json'):
 j=json.loads(p.read_bytes());refs.update((p.parent/s.get('file',f'part-{i:05d}.json')).relative_to(root).as_posix() for i,s in enumerate(j['shards']))
for p in (root/'runtime/cadastre').glob('*/_index.json'):
 j=json.loads(p.read_bytes());refs.update((p.parent/s.get('file',f'part-{i:05d}.json')).relative_to(root).as_posix() for i,s in enumerate(j['shards']))
for f in d['files']:
 p=root/f['target'];b=p.read_bytes();assert hashlib.sha256(b).hexdigest()==f['compressed_sha256'],f['target'];raw=gzip.decompress(b);assert len(raw)==f['source_bytes'] and hashlib.sha256(raw).hexdigest()==f['uncompressed_sha256'],f['target'];assert f['target'] in refs and not (root/f['source']).exists(),f['target']
assert all((root/p).is_file() for p in d['unreferenced_raw_preserved']);assert len(d['files'])==d['converted_shards'];assert sum(f['source_bytes']-f['gzip_bytes'] for f in d['files'])==d['saved_bytes']
print('Verified',len(d['files']),'lossless gzip members and index targets; bytes saved',d['saved_bytes'])
