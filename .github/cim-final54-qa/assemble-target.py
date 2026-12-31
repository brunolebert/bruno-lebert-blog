import os,sys,json,shutil,hashlib
from pathlib import Path
src=Path(os.environ['CIM_FINAL_CACHE']);scripts=Path(__file__).parent;target=Path(sys.argv[1]);rt=target/'cim-data/runtime';manifest=json.load(open(scripts/'manifest.json'));sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
for name,old in manifest['old'].items():
 f=target/name
 if old is None:assert not f.exists(),name
 else:assert f.is_file() and sha(f)==old,('BASE_MISMATCH',name)
q=json.load(open(src/'proof.json'));v=json.load(open(src/'verification.json'));assert v['status']=='PASS_EXACT_SOURCE_GEOMETRY' and v['counts']['verified']==487485
cat=json.load(open(rt/'cadastre-catalogue.v1.json'));assert len(cat['units'])==376 and sum(m['rows'] for m in cat['units'].values())==2896020
for c,m in q['units'].items():
 assert c not in cat['units'];out=rt/'cadastre'/c;assert not out.exists();shutil.copytree(src/'generated'/c,out);cat['units'][c]={k:m[k] for k in ('bbox','index','rows','edition','exploreAnchor')}
proof={'schema':'cim-cadastre-couverture-54-1','publication':False,'sources':json.load(open(src/'sources.json')),'geometry':q,'verification':v}
proofpath='maintenance/ban-semantic/qualification-cadastre-final54-20261231.json';(target/'cim-data'/proofpath).write_text(json.dumps(proof,indent=2,ensure_ascii=False))
cat['extension_20261231_final54']={'edition':'2026-09-01','new_units':54,'new_parcels':487485,'source_geometry_exact':True,'proof':proofpath}
cat['release']='CIM 2026-12-31 PCI local : couverture des 430 territoires sélectionnés';(rt/'cadastre-catalogue.v1.json').write_text(json.dumps(cat,ensure_ascii=False,separators=(',',':')))
assert len(cat['units'])==430 and sum(m['rows'] for m in cat['units'].values())==3383505
for name in manifest['code_files']:shutil.copy2(scripts/'files'/name,target/name)
for name,expected in manifest['expected'].items():assert sha(target/name)==expected,('OUTPUT_MISMATCH',name,sha(target/name),expected)
(src/'paths.txt').write_text(''.join(n+'\n' for n in sorted(manifest['expected'])))
print('PASS 399 candidate paths exact, 389 new, 10 modified, no workflow changes.')
