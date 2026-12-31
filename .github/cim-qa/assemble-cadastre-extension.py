import json,pathlib,shutil,os,sys,hashlib
from pathlib import Path
r=pathlib.Path(os.environ['CIM_PCI_CACHE'])/'cadastre-extension';target=Path(sys.argv[1]);scripts=Path(__file__).parent;root=target/'cim-data';rt=root/'runtime';p=rt/'cadastre-catalogue.v1.json';cat=json.loads(p.read_bytes());assert len(cat['units'])==138 and sum(v['rows'] for v in cat['units'].values())==1679113
proof={'departments':{},'publication':False,'purpose':'Exact official PCI source geometry; no existing parcel or old unit modified.'};n=0;size=0;units=0;shards=0
for dep in ('69','92','93','94'):
 q=json.load(open(r/dep/'proof.json'));v=json.load(open(r/dep/'verification.json'));assert v['status']=='EXACT_GEOMETRY_AND_FIELDS' and v['parcels_verified']==q['total_rows'];proof['departments'][dep]=q;proof['departments'][dep]['verification']=v
 for c,m in q['units'].items():
  assert c not in cat['units'];out=rt/'cadastre'/c;assert not out.exists();shutil.copytree(r/dep/c,out);cat['units'][c]={k:m[k] for k in ('bbox','index','rows','edition','exploreAnchor')}
  n+=m['rows'];size+=m['bytes'];shards+=m['shards'];units+=1
assert n==809437 and units==173 and shards==582;assert size<100_000_000;cat['extension_20261231']={'edition':'2026-09-01','new_units':units,'new_parcels':n,'source_geometry_exact':True,'proof':'maintenance/ban-semantic/qualification-cadastre-extension-20261231.json'};cat['release']='CIM 2026-12-31 PCI local 173 communes additionnelles';p.write_text(json.dumps(cat,ensure_ascii=False,separators=(',',':')))
proof.update(new_units=units,new_parcels=n,new_shards=shards,generated_bytes=size);(root/'maintenance/ban-semantic/qualification-cadastre-extension-20261231.json').write_text(json.dumps(proof,ensure_ascii=False,indent=2));shutil.copy2(scripts/'check-cadastre-extension.cjs',root/'maintenance/quality/check-cadastre-extension.cjs')
def patch(p,old,new):
 s=p.read_text();assert s.count(old)==1,(str(p),old,s.count(old));p.write_text(s.replace(old,new))
patch(root/'cim-cadastre-marseille.js','runtime/cadastre-catalogue.v1.json?v=20261230-tourisme-anchor','runtime/cadastre-catalogue.v1.json?v=20261231-extension173-registry2')
patch(root/'cim-cadastre-marseille.js','row.index==="cadastre/"+code+"/_index.json"','(row.index==="cadastre/"+code+"/_index.json"||row.index==="cadastre/"+code+"/index.json")')
shutil.copy2(scripts/'check-cadastre-registry.cjs',root/'maintenance/quality/check-cadastre-registry.cjs')
patch(root/'explorateur.html','cim-cadastre-marseille.js?v=20261231-retry1','cim-cadastre-marseille.js?v=20261231-extension173-registry2')
p=root/'maintenance/quality/check-live-version.cjs';a="const cad=JSON.parse(fs.readFileSync(path.join(root,'runtime/cadastre-catalogue.v1.json'),'utf8'));";b=a+"\nif(cad.extension_20261231){const q=JSON.parse(fs.readFileSync(path.join(root,cad.extension_20261231.proof),'utf8'));const full=process.env.CIM_LOCAL_ONLY==='1'||process.env.CIM_FULL_CADASTRE_VERIFY==='1';for(const d of Object.values(q.departments))for(const [c,u] of Object.entries(d.units)){assert(/^\\d{5}$/.test(c));const dir='runtime/cadastre/'+c+'/';paths.add(dir+'index.json');const fs=Object.keys(u.shard_sha256);for(const name of (full?fs:[fs[0],fs.at(-1)])){assert(/^part-extension-\\d{4}\\.json\\.gz$/.test(name));paths.add(dir+name);}}}";patch(p,a,b)
f=json.load(open(scripts/'cadastre-extension-fixtures.json'));case="""await go(ctx,cfg.name+' nouveaux contours PCI réels dans quatre départements',async p=>{for(const f of FIXTURES){await p.goto(exp+'?'+new URLSearchParams({territoire:f.code,parcelle:f.idu,lat:f.lat,lon:f.lon}),{waitUntil:'domcontentloaded'});await p.waitForFunction(f=>window.CIMCadastreMarseille?.getSelection()?.idu===f.idu,f,{timeout:35000});assert(await p.evaluate(f=>window.CIMCadastreMarseille?.getSelection()?.code===f.code,f));}});
""".replace('FIXTURES',json.dumps(f,separators=(',',':')));a="await go(ctx,cfg.name+' Rhône, Seine-Saint-Denis, Val-de-Marne : liens BAN vérifiés";patch(root/'maintenance/quality/check-ui.cjs',a,case+a)
print(json.dumps({'new_units':units,'new_parcels':n,'geometry_bytes':size,'shards':shards,'existing_units':138,'candidate_units':len(cat['units'])}))
