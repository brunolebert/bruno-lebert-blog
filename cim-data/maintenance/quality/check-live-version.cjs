'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const zlib=require('node:zlib');
const assert=require('node:assert/strict');
const root=path.resolve('cim-data');
const base=new URL(process.env.CIM_BASE||'https://conseil-immobilier-marseille.fr');
const version=process.env.CIM_EXPECTED_SHA||'controle';
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const filename='explorateur.html';
const html=fs.readFileSync(path.join(root,filename),'utf8');
const paths=new Set([filename]);
for(const match of html.matchAll(/(?:src|href)=["']([^"']+)["']/g)){
 const raw=match[1];
 if(/^(?:https?:|\/\/|#|data:)/i.test(raw)) continue;
 const relative=raw.split(/[?#]/)[0];
 if(!/\.(?:js|css)$/i.test(relative))continue;
 const local=path.resolve(root,relative);
 assert(local.startsWith(root+path.sep),'Ressource hors périmètre : '+relative);
 assert(fs.existsSync(local),'Ressource locale absente : '+relative);
 paths.add(relative);
}
assert(paths.size>=10,'Périmètre de comparaison incomplet');
if(fs.existsSync(path.join(root,'assets/guide-cim-data.mp4')))paths.add('assets/guide-cim-data.mp4');
for(const key of ['comparables','syndic','neuf','ar']){const f='assets/guide-'+key+'.mp4';assert(fs.existsSync(path.join(root,f)),'Vidéo de chapitre absente : '+key);paths.add(f);}
assert(fs.existsSync(path.join(root,'programmes/lyon-brs-secours.json')));paths.add('programmes/lyon-brs-secours.json');
for(const name of ['index.html','prix-m2-marseille-par-arrondissement.html','estimation-immobiliere-marseille-prix-m2.html','bibliotheque-immobilier-marseille.html'])paths.add('../'+name);
// All published ARCEP communal shards are small enough to verify exhaustively.
// Read from the checked-out exact reference, not a mutable live catalogue.
const fibreDir=path.join(root,'fibre-communes');
if(fs.existsSync(fibreDir)){
 const files=fs.readdirSync(fibreDir).filter(x=>/^(?:[0-9]{2,3}|2A|2B|catalogue)\.json$/.test(x)).sort();
 assert(files.includes('catalogue.json')&&files.length>=100,'Catalogue ARCEP incomplet');
 for(const f of files) paths.add('fibre-communes/'+f);
}

const bpeIndex=path.join(root,'bpe/index-spatial.json');
if(fs.existsSync(bpeIndex)){
 const index=JSON.parse(fs.readFileSync(bpeIndex,'utf8'));assert.equal(index.schema,'cim-bpe-index-2');
 paths.add('bpe/index-spatial.json');paths.add('bpe/catalogue.json');
 for(const name of Object.keys(index.groups)){assert(/^(?:[0-9]{2,3}|2A|2B)-[0-9]{2}\.json\.gz$/.test(name));paths.add('bpe/'+name);}
 for(const {file} of index.scope_files){assert(/^scope-national\/[0-9]{2}\.json\.gz$/.test(file));paths.add('bpe/'+file);}
 for(const f of ['fflate.min.js','LICENSE.txt','MANIFEST.json'])paths.add('vendor/fflate-0.8.2/'+f);
}
const socialIndex=path.join(root,'social-buildings/index.json');
if(fs.existsSync(socialIndex)){const index=JSON.parse(fs.readFileSync(socialIndex,'utf8'));assert.equal(index.schema,'cim-social-building-index-1');paths.add('social-buildings/index.json');paths.add('social-buildings/README.txt');for(const file of Object.keys(index.groups)){assert(/^(?:[0-9]{2,3}|2A|2B)-[0-9]{2}\.json\.gz$/.test(file));paths.add('social-buildings/'+file);}}
const communalIndex=path.join(root,'rpls-communes/index.json');
if(fs.existsSync(communalIndex)){const index=JSON.parse(fs.readFileSync(communalIndex,'utf8'));assert.equal(index.schema,'cim-rpls-commune-index-1');paths.add('rpls-communes/index.json');for(const dep of Object.keys(index.parts)){assert(/^(?:[0-9]{2,3}|2A|2B)$/.test(dep));paths.add('rpls-communes/'+dep+'.json');}}
if(fs.existsSync(path.join(root,'marches/alpilles.html'))){for(const file of ['marches/alpilles.html','index.html','sitemap-marches.xml','../sitemap.xml','../sitemap-gsc.xml'])paths.add(file);}
if(fs.existsSync(path.join(root,'ecln/departements.json')))paths.add('ecln/departements.json');
for(const kind of ['abc','loyers']){const f=path.join(root,'habitat',kind,'index.json');if(fs.existsSync(f)){const z=JSON.parse(fs.readFileSync(f,'utf8'));assert.equal(z.schema,'cim-'+(kind==='abc'?'abc':'loyers')+'-index-1');paths.add('habitat/'+kind+'/index.json');for(const code of Object.keys(z.parts)){assert(/^(?:[0-9]{2,3}|2A|2B)$/.test(code));paths.add('habitat/'+kind+'/'+code+'.json.gz');}}}
for(const lic of ['lo','odbl']){const dir='transit-'+lic,idx=path.join(root,dir,'index.json');if(fs.existsSync(idx)){const z=JSON.parse(fs.readFileSync(idx,'utf8'));assert.equal(z.schema,'cim-transit-pilot-1');paths.add(dir+'/index.json');for(const code of Object.keys(z.sources)){assert(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code));paths.add(dir+'/'+code+'.json.gz');}paths.add(dir+'/README.md');}}
for(const [city,code] of [['toulouse','31555'],['nice','06088'],['lille','59350'],['dijon','21231']]){const rel='decoupages-municipaux/'+city+'-markets-candidate.json';const full=path.join(root,rel);if(fs.existsSync(full)){require(path.join(root,'cim-municipal-prices.js')).validate(code,JSON.parse(fs.readFileSync(full,'utf8')));paths.add(rel);}}
if(fs.existsSync(path.join(root,'decoupages-municipaux-odbl/README.txt'))){for(const name of ['montpellier-contours.geojson','montpellier-prix.json','rennes-contours.geojson','rennes-prix.json','angers-contours.geojson','angers-prix.json','README.txt'])paths.add('decoupages-municipaux-odbl/'+name);}
const ctxManifest=path.join(root,'maintenance/insee-parc/market-context-manifest.json');if(fs.existsSync(ctxManifest)){const c=JSON.parse(fs.readFileSync(ctxManifest,'utf8'));for(const name of Object.keys(c.proof)){assert(/^[a-z0-9-]+\.html$/.test(name));paths.add('marches/'+name);}}
const inseeParc=path.join(root,'insee-parc/index.json');if(fs.existsSync(inseeParc)){const z=JSON.parse(fs.readFileSync(inseeParc,'utf8'));assert.equal(z.schema,'cim-insee-parc-index-1');paths.add('insee-parc/index.json');for(const code of Object.keys(z.parts)){assert(/^[0-9]$/.test(code));paths.add('insee-parc/'+code+'.json.gz');}paths.add('insee-parc/README.txt');}
const fiscalHistory=path.join(root,'fiscalite-historique/index.json');if(fs.existsSync(fiscalHistory)){const z=JSON.parse(fs.readFileSync(fiscalHistory,'utf8'));assert.equal(z.schema,'cim-fiscalite-history-1');paths.add('fiscalite-historique/index.json');for(const code of Object.keys(z.parts)){assert(/^[0-9]$/.test(code));paths.add('fiscalite-historique/'+code+'.json.gz');}}
const fiscal=path.join(root,'fiscalite-communes/index.json');if(fs.existsSync(fiscal)){const z=JSON.parse(fs.readFileSync(fiscal,'utf8'));assert.equal(z.schema,'cim-fiscalite-index-1');paths.add('fiscalite-communes/index.json');for(const code of Object.keys(z.parts)){assert(/^[0-9]$/.test(code));paths.add('fiscalite-communes/'+code+'.json.gz');}}
for(const f of ['dvf-official/departements.json','prix-departements/contours-1000m.geojson.gz','prix-departements/README.txt'])paths.add(f);
const dvfIndex=path.join(root,'dvf-official/index.json');if(fs.existsSync(dvfIndex)){const index=JSON.parse(fs.readFileSync(dvfIndex,'utf8'));assert.equal(index.schema,'cim-dvf-official-index-1');paths.add('dvf-official/index.json');for(const code of Object.keys(index.parts)){assert(/^(?:[0-9]{2,3}|2A|2B)$/.test(code));paths.add('dvf-official/'+code+'.json');}}

const ceremaIndex=path.join(root,'historique-cerema/index.json');if(fs.existsSync(ceremaIndex)){const z=JSON.parse(fs.readFileSync(ceremaIndex,'utf8'));assert.equal(z.schema,1);assert.equal(z.edition,'DV3F 2026-1');paths.add('historique-cerema/index.json');for(const code of Object.keys(z.groups)){assert(/^[0-9]$/.test(code));paths.add('historique-cerema/'+code+'.json.gz');}}
const triIndex=path.join(root,'historique-cerema-tri/index.json');if(fs.existsSync(triIndex)){const z=JSON.parse(fs.readFileSync(triIndex,'utf8'));assert.equal(z.schema,1);assert.equal(z.window,3);paths.add('historique-cerema-tri/index.json');for(const code of Object.keys(z.groups)){assert(/^[0-9]$/.test(code));paths.add('historique-cerema-tri/'+code+'.json.gz');}}
const historicIndex=path.join(root,'historique-marche/index.json');
if(fs.existsSync(historicIndex)){const z=JSON.parse(fs.readFileSync(historicIndex,'utf8'));assert.equal(z.schema,1);assert.equal(z.geo,'2020');paths.add('historique-marche/index.json');for(const code of Object.keys(z.parts)){assert(/^[0-9]$/.test(code));paths.add('historique-marche/'+code+'.json.gz');}}
if(fs.existsSync(path.join(root,'prix-iris-extended.json.gz')))paths.add('prix-iris-extended.json.gz');
if(fs.existsSync(path.join(root,'prix-iris-extra-geometrie.json.gz')))paths.add('prix-iris-extra-geometrie.json.gz');
if(fs.existsSync(path.join(root,'naf-activites.json')))paths.add('naf-activites.json');
const demoIris=path.join(root,'demographie/iris/index.json');if(fs.existsSync(demoIris)){const z=JSON.parse(fs.readFileSync(demoIris,'utf8'));assert.equal(z.geography,'2025-01-01');paths.add('demographie/iris/index.json');for(const code of Object.keys(z.parts)){assert(/^[0-9]$/.test(code));paths.add('demographie/iris/'+code+'.json.gz');}}
const propIndex=path.join(root,'propriete-morale/index.json');if(fs.existsSync(propIndex)){const z=JSON.parse(fs.readFileSync(propIndex,'utf8'));assert.equal(z.edition,'2026-01-01');paths.add('propriete-morale/index.json');for(const code of Object.keys(z.groups)){assert(/^\d{2}-\d{3}\.json\.gz$/.test(code));paths.add('propriete-morale/'+code);}}

// Compare exhaustively the new ARCEP IPE shards and the source-specific fallback catalogues.
const oiIndex=path.join(root,'fibre-quality/oi-index.json');
if(fs.existsSync(oiIndex)){const z=JSON.parse(fs.readFileSync(oiIndex,'utf8'));assert.equal(z.schema,1);assert.equal(z.edition,'2026_T3');for(const f of ['oi-index.json','oi-names.json','quality.json'])paths.add('fibre-quality/'+f);for(const [dep,m] of Object.entries(z.departements)){assert(/^\d{2,3}$/.test(dep));assert.equal(m.files.length,m.buckets);for(const k of m.files){assert(Number.isInteger(k));const f='fibre-quality/oi/'+dep+'/'+k+'.json.gz',bytes=fs.readFileSync(path.join(root,f));assert.equal(bytes.length,m.hashes[k].bytes);assert.equal(sha(bytes),m.hashes[k].sha256);paths.add(f);}}}
if(fs.existsSync(path.join(root,'programmes/nantes-accession-secours.json')))paths.add('programmes/nantes-accession-secours.json');
const bruitIndex=path.join(root,'bruit-transport/index.json');if(fs.existsSync(bruitIndex)){const z=require(path.join(root,'cim-bruit-transport.js')).validateIndex(JSON.parse(fs.readFileSync(bruitIndex,'utf8')));paths.add('bruit-transport/index.json');paths.add('bruit-transport/README.md');for(const m of Object.values(z.rows)){const f='bruit-transport/'+m.path,bytes=fs.readFileSync(path.join(root,f));assert.equal(bytes.length,m.bytes);assert.equal(sha(bytes),m.sha256);paths.add(f);}}

const mobileIndex=path.join(root,'mobile-qualite/index.json');if(fs.existsSync(mobileIndex)){const lib=require(path.join(root,'cim-mobile-qualite.js')),z=lib.validateIndex(JSON.parse(fs.readFileSync(mobileIndex,'utf8')));paths.add('mobile-qualite/index.json');paths.add('mobile-qualite/README.md');for(const [g,m] of Object.entries(z.parts)){assert(/^\d$/.test(g));const f='mobile-qualite/'+g+'.json.gz',bytes=fs.readFileSync(path.join(root,f));assert.equal(bytes.length,m.bytes);assert.equal(sha(bytes),m.sha256);const groups=JSON.parse(zlib.gunzipSync(bytes));assert.deepEqual(Object.keys(groups).sort(),m.departements);for(const d of Object.values(groups))for(const a of Object.values(d))lib.validateArea(a);paths.add(f);}}

const coverIndex=path.join(root,'mobile-couverture/index.json');if(fs.existsSync(coverIndex)){const z=require(path.join(root,'cim-mobile-couverture.js')).validateIndex(JSON.parse(fs.readFileSync(coverIndex,'utf8')));paths.add('mobile-couverture/index.json');paths.add('mobile-couverture/README.md');for(const m of Object.values(z.groups)){const f='mobile-couverture/'+m.file,bytes=fs.readFileSync(path.join(root,f));assert.equal(bytes.length,m.bytes);assert.equal(sha(bytes),m.sha256);paths.add(f);}if(process.env.CIM_LOCAL_ONLY==='1')require('../mobile-couverture/check.cjs');}

const scolaireIndex=path.join(root,'carte-scolaire/index.json');if(fs.existsSync(scolaireIndex)){const z=require(path.join(root,'cim-carte-scolaire.js')).validateIndex(JSON.parse(fs.readFileSync(scolaireIndex,'utf8')));paths.add('carte-scolaire/index.json');paths.add('carte-scolaire/README.md');for(const m of Object.values(z.parts)){const f='carte-scolaire/'+m.file,b=fs.readFileSync(path.join(root,f));assert.equal(b.length,m.bytes);assert.equal(sha(b),m.sha256);paths.add(f);}const f='carte-scolaire/schools.json.gz',b=fs.readFileSync(path.join(root,f));assert.equal(b.length,z.schools.bytes);assert.equal(sha(b),z.schools.sha256);paths.add(f);if(process.env.CIM_LOCAL_ONLY==='1')require('../carte-scolaire/check.cjs');}
const qpvIndex=JSON.parse(fs.readFileSync(path.join(root,'runtime/qpv/cim-index-spatial.json'),'utf8'));
for(const f of ['cim-index-spatial.json','cim-index-spatial.original.json.gz','cim-index-source.json','cim-manifest.json'])paths.add('runtime/qpv/'+f);paths.add('maintenance/quality/qpv-compression-proof.json');for(const entry of qpvIndex.files){assert(/^part-[0-9]+\.json\.gz$/.test(entry.file));paths.add('runtime/qpv/'+entry.file);}
// Verify the public catalogs and representative compressed data paths used by every gzip consumer.
const anchors=['runtime/territory-index.json','runtime/territory-index-extra.json','runtime/territory-index-national.json.gz','runtime/territoires-navigation.json','runtime/index-codes-postaux.json','runtime/cadastre-catalogue.v1.json','runtime/ban-bundles/catalog.json','rnic/catalogue.json','fibre-national/catalog.json','fibre-static/catalog.json','prix-iris-statistiques.json.gz','rpls/catalogue.json','MARCHES_DVF_2021_2026.json'];
for(const f of anchors){assert(fs.existsSync(path.join(root,f)),'Référence locale absente '+f);paths.add(f);}
const cad=JSON.parse(fs.readFileSync(path.join(root,'runtime/cadastre-catalogue.v1.json'),'utf8'));
if(cad.extension_20261231){const q=JSON.parse(fs.readFileSync(path.join(root,cad.extension_20261231.proof),'utf8'));const full=process.env.CIM_LOCAL_ONLY==='1'||process.env.CIM_FULL_CADASTRE_VERIFY==='1';for(const d of Object.values(q.departments))for(const [c,u] of Object.entries(d.units)){assert(/^\d{5}$/.test(c));const dir='runtime/cadastre/'+c+'/';paths.add(dir+'index.json');const fs=Object.keys(u.shard_sha256);for(const name of (full?fs:[fs[0],fs.at(-1)])){assert(/^part-extension-\d{4}\.json\.gz$/.test(name));paths.add(dir+name);}}}
if(cad.extension_20261231_provence){const q=JSON.parse(fs.readFileSync(path.join(root,cad.extension_20261231_provence.proof),'utf8'));const full=process.env.CIM_LOCAL_ONLY==='1'||process.env.CIM_FULL_CADASTRE_VERIFY==='1';for(const [c,u] of Object.entries(q.geometry.units)){assert(/^13\d{3}$/.test(c));const dir='runtime/cadastre/'+c+'/';paths.add(dir+'index.json');const names=Object.keys(u.shard_sha256);for(const n of (full?names:[names[0],names.at(-1)]))paths.add(dir+n);}paths.add(cad.extension_20261231_provence.proof);paths.add('runtime/pci-reference-index/13.json.gz');const b=JSON.parse(fs.readFileSync(path.join(root,'runtime/ban-parcel-reference/catalog.json'),'utf8'));paths.add('runtime/ban-parcel-reference/catalog.json');for(const [c,m] of Object.entries(b.territoires)){assert(m.file===c+'.json.gz');paths.add('runtime/ban-parcel-reference/'+m.file);}}
if(cad.extension_20261231_final54){const q=JSON.parse(fs.readFileSync(path.join(root,cad.extension_20261231_final54.proof),'utf8'));const full=process.env.CIM_LOCAL_ONLY==='1'||process.env.CIM_FULL_CADASTRE_VERIFY==='1';for(const [c,u] of Object.entries(q.geometry.units)){assert(/^\d{5}$/.test(c));const dir='runtime/cadastre/'+c+'/';paths.add(dir+'index.json');const names=Object.keys(u.shard_sha256);for(const n of (full?names:[names[0],names.at(-1)]))paths.add(dir+n);}paths.add(cad.extension_20261231_final54.proof);}
const ban=JSON.parse(fs.readFileSync(path.join(root,'runtime/ban-bundles/catalog.json'),'utf8'));
if(ban.qualification_final54_links_20261231){const q=ban.qualification_final54_links_20261231;for(const f of q.files){assert(/^group-(83|84|91|95)-[0-9]{2}\.json\.gz$/.test(f));paths.add('runtime/ban-bundles/'+f);}paths.add(q.proof);paths.add(q.verification);}
if(ban.qualification_quarantine_links_20261231){const q=ban.qualification_quarantine_links_20261231;for(const f of q.files){assert(/^group-(92|93|94)-[0-9]{2}\.json\.gz$/.test(f));paths.add('runtime/ban-bundles/'+f);}paths.add(q.proof);}
if(ban.qualification_pci_reference_69_93_94_20261231){for(const f of ban.qualification_pci_reference_69_93_94_20261231.files){assert(/^group-(69|93|94)-[0-9]{2}\.json\.gz$/.test(f));paths.add('runtime/ban-bundles/'+f);}for(const d of ['69','93','94'])paths.add('runtime/pci-reference-index/'+d+'.json.gz');}
if(ban.qualification_pci_reference_92_20261231){for(const f of ban.qualification_pci_reference_92_20261231.files){assert(/^group-92-[0-9]{2}\.json\.gz$/.test(f));paths.add('runtime/ban-bundles/'+f);}paths.add('runtime/pci-reference-index/index.json');paths.add('runtime/pci-reference-index/92.json.gz');}
if(ban.qualification_groupes_20261231)for(const f of ban.qualification_groupes_20261231.files){assert(/^group-[0-9A-Z]{2,3}-[0-9]{2}\.json\.gz$/.test(f));const p='runtime/ban-bundles/'+f;assert(fs.existsSync(path.join(root,p)));paths.add(p);}
if(ban.actualisation_33_20261231)for(const [code,meta] of Object.entries(ban.territoires)){if(!code.startsWith('33'))continue;const f='runtime/ban-bundles/'+(meta.file||code+'.json.gz');assert(fs.existsSync(path.join(root,f)));paths.add(f);}
const rnic=JSON.parse(fs.readFileSync(path.join(root,'rnic/catalogue.json'),'utf8'));
for(const code of ['13205','75101','69381','33063','44109','31555','13036','13011','06088','67482','13001']){
 if(cad.units[code]){
  const base='runtime/cadastre/'+code+'/',index=base+'index.json';assert(fs.existsSync(path.join(root,index)),'Index public cadastral absent '+code);paths.add(index);
  const c=JSON.parse(fs.readFileSync(path.join(root,index),'utf8'));assert(c.shards.length>0);
  for(const item of [c.shards[0],c.shards.at(-1)]){assert(!item.file.includes('/')&&fs.existsSync(path.join(root,base,item.file)));paths.add(base+item.file);}
 }
 if(ban.territoires[code]){const f='runtime/ban-bundles/'+(ban.territoires[code].file||code+'.json.gz');assert(fs.existsSync(path.join(root,f)));paths.add(f);}
 if(rnic.territoires[code]){const f='rnic/'+rnic.territoires[code].file;assert(fs.existsSync(path.join(root,f)));paths.add(f);}
}
for(const f of ['fibre-national/13/7.json.gz','fibre-static/13036/profiles.json.gz','fibre-static/13036/0.json.gz']){assert(fs.existsSync(path.join(root,f)));paths.add(f);}

const ventPath='vent/stations.json.gz';if(fs.existsSync(path.join(root,ventPath))){const vent=require(path.join(root,'cim-vent-stations.js')).validate(JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root,ventPath)))));assert.equal(Object.keys(vent.stations).length,734);assert.equal(Object.values(vent.stations).filter(s=>s.eligible_comparison).length,724);paths.add(ventPath);}
const creditPath='credit/credit-departements.json';if(fs.existsSync(path.join(root,creditPath))){const j=require(path.join(root,'cim-credit-territoire.js')).validate(JSON.parse(fs.readFileSync(path.join(root,creditPath),'utf8')));assert.equal(Object.keys(j.departments).length,96);paths.add(creditPath);}
const spatialDir='runtime/comparables-spatial/';const spatialIndex=JSON.parse(fs.readFileSync(path.join(root,spatialDir+'index.json')));paths.add(spatialDir+'index.json');if(Array.isArray(spatialIndex.gzip_files))for(const f of fs.readdirSync(path.join(root,spatialDir)))if(f!=='index.json'){assert(/^(?:\d{2}|2[AB])\d{3}(?:-pieces|-dvf-ban-v2)?\.json(?:\.gz)?$/.test(f));paths.add(spatialDir+f);}
if(fs.existsSync(path.join(root,'decouverte-eyragues.html'))){require('./check-decouverte-eyragues.cjs');require('./check-guide-map.cjs');for(const f of ['decouverte-eyragues.html','decouverte-eyragues.js','decouverte/eyragues.json','decouverte/eyragues-rues.json']){assert(fs.existsSync(path.join(root,f)));paths.add(f);}}
// Culture: exact qualified catalogue, 104 compact groups + catalogue + separate Paris plaques, plus quality index.
assert.equal([...html.matchAll(/src=["']cim-culture\.js\?v=20270102-v4-quality-history-card1["']/g)].length,1,'Import Culture V4 unique obligatoire');
assert(paths.has('cim-gzip.js')&&paths.has('cim-culture.js'),'Ressources Culture et lecteur gzip obligatoires');
const cultureDir='runtime/culture/';const cultureCatalog=JSON.parse(fs.readFileSync(path.join(root,cultureDir+'catalog.json'),'utf8'));
assert.equal(cultureCatalog.schema,'cim-tourisme-merimee-group-catalog-1');assert.equal(cultureCatalog.license,'Licence Ouverte 2.0');assert.equal(cultureCatalog.counts.included,43976);assert.equal(cultureCatalog.source_sha256,'d3abae4b25f268445f865a1de844c720c849c53195bf198d4b0c1a8c8686f54f');assert.equal(Object.keys(cultureCatalog.groups).length,104);assert.equal(Object.keys(cultureCatalog.tile_groups).length,1146);
const cultureFiles=new Set(['catalog.json','paris-plaques.json.gz']);let cultureCount=0;
for(const [g,m] of Object.entries(cultureCatalog.groups)){assert(/^\d{3}-\d{3}(?:-[hq])?$/.test(g));const f=g+'.json.gz',b=fs.readFileSync(path.join(root,cultureDir+f));assert.equal(b.length,m.bytes);assert.equal(sha(b),m.sha256);cultureFiles.add(f);cultureCount+=m.records;}
assert.equal(cultureCount,43976);assert.equal(cultureFiles.size,106);assert.equal(cultureCatalog.paris_plaques.license,'ODbL 1.0');assert.equal(cultureCatalog.paris_plaques.records,2619);assert.equal(cultureCatalog.paris_plaques.path,'paris-plaques.json.gz');const parisCulture=fs.readFileSync(path.join(root,cultureDir+'paris-plaques.json.gz'));assert.equal(parisCulture.length,cultureCatalog.paris_plaques.bytes);assert.equal(sha(parisCulture),cultureCatalog.paris_plaques.sha256);
const qualityCulture=fs.readFileSync(path.join(root,cultureDir+'quality-index.json'));assert.equal(qualityCulture.length,20917);assert.equal(sha(qualityCulture),'b8aa467d7c92bc4f4d8205c4ac8121934eef197bc333d930d578fd1ba313f13b');cultureFiles.add('quality-index.json');assert.equal(cultureFiles.size,107);for(const f of cultureFiles)paths.add(cultureDir+f);
for(const f of ['decouverte-eyragues.html','decouverte-eyragues.js','decouverte/eyragues.json','decouverte/eyragues-rues.json']){assert(fs.existsSync(path.join(root,f)),'Guide Eyragues absent : '+f);paths.add(f);}
assert.equal(sha(fs.readFileSync(path.join(root,'decouverte/eyragues.json'))),'1ffb419dd0bb449d2a7a0d9ef59e3be32b56f0866051bb1d0bb342917b1f454c','Tracés IGN et guide historique préservés');
assert.equal(sha(fs.readFileSync(path.join(root,'decouverte/eyragues-rues.json'))),'f6c4f1f17e40ff011f2c6ac277c5d3fcd4e19269b36ec7d07c0e9d449ed241b4','Noms BAN IGN qualifiés, source exacte');
// OCR local à la demande : qualification des actifs, du corpus 13036 et de son import unique.
assert.equal([...html.matchAll(/src=["']cim-plaque-scan\.js\?v=20270102-ocr1-story1-camera2["']/g)].length,1,'Import OCR unique');
assert.equal([...fs.readFileSync(path.join(root,'decouverte-eyragues.html'),'utf8').matchAll(/src=["']cim-plaque-scan\.js\?v=20270102-ocr1-story1-camera2["']/g)].length,1,'Import OCR guide unique');
const ocrDir='vendor/ocr-6.0.1/',ocrManifest=fs.readFileSync(path.join(root,ocrDir+'MANIFEST.json'));assert.equal(sha(ocrManifest),'5084fe19d6323e19e08b00e001a7c21af13cd68fbb5fb59fcf11382bd230cb72','Manifest OCR exact');const ocrFiles=JSON.parse(ocrManifest).files;assert.equal(ocrFiles.length,29);require('./check-plaque-data.cjs');for(const f of ocrFiles){assert(/^[a-zA-Z0-9._/-]+$/.test(f.path)&&!f.path.includes('..'));paths.add(ocrDir+f.path);}paths.add(ocrDir+'MANIFEST.json');paths.add('cim-plaque-scan.js');paths.add('decouverte/eyragues-odonymie.json');
// Histoires Eyragues : source et 2 actifs strictement qualifiés, pas d'épingle ajoutée.
const storyResources={'decouverte/eyragues-editorial-candidat.json':'86ee04a529d2fb28adea0ff52810cabf2fe805a8c3c709140ea92e83ecdbd136','decouverte/eyragues-histoires.css':'bb86503732178b40439f571877d57455b9183211a777a568559d418ae2e1bdff','decouverte/eyragues-histoires.js':'a0389fe053080ab00b04bb6791e3bab527ec074ddefb5fd013cde01fac26b00e'};for(const [f,h] of Object.entries(storyResources)){assert.equal(sha(fs.readFileSync(path.join(root,f))),h,'Actif Histoires exact : '+f);paths.add(f);}const storyGuideHTML=fs.readFileSync(path.join(root,'decouverte-eyragues.html'),'utf8');assert.equal([...storyGuideHTML.matchAll(/href=["']decouverte\/eyragues-histoires\.css\?v=20270102-1["']/g)].length,1);assert.equal([...storyGuideHTML.matchAll(/src=["']decouverte\/eyragues-histoires\.js\?v=20270102-audio1["']/g)].length,1);assert.equal([...storyGuideHTML.matchAll(/id=["']villageStories["']/g)].length,1);
// Voix A Eyragues : source exacte et ressources locales, fichier périmé exclu.
require('./check-eyragues-audio.cjs');
const voiceFolder='decouverte/audio/eyragues/',voiceManifest=JSON.parse(fs.readFileSync(path.join(root,voiceFolder+'manifest.json')));
for(const f of ['decouverte/eyragues-audio.js',voiceFolder+'manifest.json',voiceFolder+'CREDITS.txt',...voiceManifest.map(v=>voiceFolder+v.file)])paths.add(f);
assert.equal([...storyGuideHTML.matchAll(/src=["']decouverte\/eyragues-audio\.js\?v=20270102-a1["']/g)].length,1,'Import voix A unique');
// Route pilot: exact public resources and independent downloadable ODbL derivative.
const corridorResources={"index.html":{"bytes":2588,"sha256":"0cbb1d4c18c7c9a66165424dd48f64d9c1769c362b46447fb3b99d482bc076db"},"ui.js":{"bytes":5081,"sha256":"87084386aecfd0c9ec7b0372a2972f0942280771d7165b9e2387fd256dee2ea9"},"corridor.js":{"bytes":4095,"sha256":"983ee8828ca87a88d9018c58ab544818271a0d2c0ac770270bbc8f528013d0c8"},"memory.js":{"bytes":990,"sha256":"decfcc874fc9e901c5059fe61b42a1bc55dc20ada2f62d5cf703c42e26a9c171"},"recits.json":{"bytes":10788,"sha256":"0f20e500935571e198051d69790cb0cfaf59a5edc4a990cbd8b8c45934927fc9"},"corridor-odbl.json":{"bytes":99216,"sha256":"48920b29fda335be59c8ae0c8d78ebab6ca46977c8396078527bf7a7dd641bea"},"corridor-odbl-download.zip":{"bytes":93065,"sha256":"f04c056ab7679b759ef31b1e6a8f19a2ec9e2d312d0aaa0cc420830bdd5e235c"},"ODbL-NOTICE.txt":{"bytes":504,"sha256":"caa44d930badf1734706c4137a4a302f42c9bd9e6c2bbfe228eff71066ef7a64"}};
for(const [f,m] of Object.entries(corridorResources)){const rel='decouverte/route-corridors/'+f,b=fs.readFileSync(path.join(root,rel));assert.equal(b.length,m.bytes);assert.equal(sha(b),m.sha256);paths.add(rel);}
if(process.env.CIM_LOCAL_ONLY==='1'){require('./check-new-sources-test.cjs')();for(const file of paths){const f=path.join(root,file);assert(fs.statSync(f).isFile());sha(fs.readFileSync(f));}console.log('PASS '+paths.size+' références physiques du contrôle public présentes sur le candidat.');process.exit(0);}
async function compare(file){
 const local=fs.readFileSync(path.join(root,file)),expected=sha(local);
 const url=new URL('/cim-data/'+file,base);
 url.searchParams.set('cim_qa',version);
 let last='';
 for(let attempt=0;attempt<5;attempt++){
  try{
   const r=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000),headers:{'Cache-Control':'no-cache','User-Agent':'CIM-Data-Quality/1.0'}});
   if(!r.ok){last='HTTP '+r.status;await r.body?.cancel();}
   else {const bytes=Buffer.from(await r.arrayBuffer()),actual=sha(bytes);if(actual===expected)return {file,ok:true,sha:expected};if(!file.startsWith('runtime/culture/')&&file.endsWith('.gz')&&bytes[0]!==31&&local[0]===31&&actual===sha(zlib.gunzipSync(local)))return {file,ok:true,sha:actual,decoded:true};last='SHA servi '+actual+' != '+expected;}
  }catch(e){last=String(e);}
  if(attempt<4)await wait(10000);
 }
 return {file,ok:false,error:last};
}
(async()=>{
 const items=[...paths],results=[];
 for(let i=0;i<items.length;i+=4)results.push(...await Promise.all(items.slice(i,i+4).map(compare)));
 const failures=results.filter(r=>!r.ok);
 const summary=['## Concordance de la version publique','Référence : '+version, (results.length-failures.length)+'/'+results.length+' fichiers d’entrée et ressources locales conformes à l’octet.',...results.map(r=>'- '+r.file+' : '+(r.ok?'SHA256 '+r.sha+(r.decoded?' (contenu décompressé exact)':''):r.error))].join('\n');
 console.log(summary);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary+'\n');
 if(failures.length)throw Error(failures.length+' ressources publiques ne correspondent pas à la référence');
})().catch(e=>{console.error(e);process.exitCode=1;});


