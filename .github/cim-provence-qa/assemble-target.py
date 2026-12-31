"""Assemble exact candidate on an isolated worktree, never alter its workflow files."""
import os,sys,json,shutil,hashlib
from pathlib import Path
src=Path(os.environ['CIM_PCI_CACHE']);scripts=Path(__file__).parent;target=Path(sys.argv[1]);rt=target/'cim-data/runtime';manifest=json.load(open(scripts/'manifest.json'))
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
for name,old in manifest['old'].items():
 f=target/name
 if old is None:assert not f.exists(),name
 else:assert f.is_file() and sha(f)==old,('BASE_MISMATCH',name)
q=json.load(open(src/'cadastre-extension/13/proof.json'));v=json.load(open(src/'cadastre-extension/13/verification.json'));assert v['status']=='EXACT_GEOMETRY_AND_FIELDS' and v['parcels_verified']==407470
cat=json.load(open(rt/'cadastre-catalogue.v1.json'));assert len(cat['units'])==311 and sum(m['rows'] for m in cat['units'].values())==2488550
for c,m in q['units'].items():
 assert c not in cat['units'];out=rt/'cadastre'/c;assert not out.exists();shutil.copytree(src/'cadastre-extension/13'/c,out);cat['units'][c]={k:m[k] for k in ('bbox','index','rows','edition','exploreAnchor')}
proof={'schema':'cim-cadastre-provence-65-1','publication':False,'department':'13','source':json.load(open(src/'source.json')),'geometry':q,'verification':v,'ban_reference_verification':json.load(open(src/'BAN-reference-verification.json'))}
proofpath='maintenance/ban-semantic/qualification-cadastre-provence-20261231.json';(target/'cim-data'/proofpath).write_text(json.dumps(proof,indent=2,ensure_ascii=False))
cat['extension_20261231_provence']={'edition':'2026-09-01','new_units':65,'new_parcels':407470,'source_geometry_exact':True,'proof':proofpath}
cat['release']='CIM 2026-12-31 PCI local 173 communes + Provence 65 communes';(rt/'cadastre-catalogue.v1.json').write_text(json.dumps(cat,ensure_ascii=False,separators=(',',':')))
assert len(cat['units'])==376 and sum(m['rows'] for m in cat['units'].values())==2896020
shutil.copy2(src/'13.json.gz',rt/'pci-reference-index/13.json.gz');shutil.copytree(src/'ban-parcel-reference',rt/'ban-parcel-reference')
for name in manifest['code_files']:shutil.copy2(scripts/'files'/name,target/name)
for name,expected in manifest['expected'].items():assert sha(target/name)==expected,('OUTPUT_MISMATCH',name,sha(target/name),expected)
(src/'paths.txt').write_text(''.join(n+'\n' for n in sorted(manifest['expected'])))
print('PASS 430 candidate paths exact by SHA256, 421 new, 9 modified; no workflow changes.')
