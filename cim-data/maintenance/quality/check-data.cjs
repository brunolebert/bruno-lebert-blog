const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),assert=require('node:assert/strict');
const root=process.env.CIM_ROOT||path.resolve('cim-data');const read=p=>{let b=fs.readFileSync(path.join(root,p));return JSON.parse(b[0]===31&&b[1]===139?zlib.gunzipSync(b):b)};
const nav=read('runtime/territoires-navigation.json').territoires,geom=read('cim-prix-residentiel.json').features,market=read('MARCHES_DVF_2021_2026.json'),codes=new Set(nav.map(t=>t.code));
assert(codes.size===nav.length&&nav.length>=430,'Couverture navigation');assert.equal(geom.length,nav.length,'Couverture carte');assert.deepEqual(new Set(geom.map(f=>String(f.properties.code))),codes,'Codes exacts');
let stats=0;for(const [code,m] of Object.entries(market))for(const k of ['Appartement','Maison'])for(const [period,v] of Object.entries(m[k])){assert(Number.isInteger(v.n)&&v.n>=0,code+' '+period);assert.equal(v.mediane!==null,v.n>=30,code+' seuil');if(v.mediane!==null)assert(v.mediane>0&&v.mediane<=100000);stats++;}
const cat=read('rpls/catalogue.json'),iris=new Map;let total=0;for(const s of cat.shards){const g=read('rpls/'+s.file);assert.equal(g.features.length,s.count);for(const f of g.features){const p=f.properties;assert(!iris.has(p.code),'IRIS doublon');iris.set(p.code,p.territoire);assert(codes.has(p.territoire));assert(['Polygon','MultiPolygon'].includes(f.geometry.type));total++;}}
const extra=require(path.join(root,'cim-iris-price-extra.js')).validate(read('prix-iris-extra-geometrie.json.gz')),extraIris=new Map;for(const [code,features] of Object.entries(extra.territories))for(const f of features){const id=f.properties.code;assert(!extraIris.has(id),'IRIS supplémentaire doublon '+id);if(iris.has(id))assert.equal(iris.get(id),code,'IRIS sources divergentes '+id);extraIris.set(id,code);}assert.equal(extraIris.size,683,'Géométries supplémentaires');
const ir=read('prix-iris-statistiques.json.gz');let irCount=0;for(const [c,fs] of Object.entries(ir.statistics)){assert(codes.has(c)||Object.hasOwn(extra.territories,c),'Territoire IRIS inconnu '+c);for(const [id,x] of Object.entries(fs)){assert.equal(Object.hasOwn(extra.territories,c)?extraIris.get(id):iris.get(id),c,'IRIS sans géométrie correspondante '+id);for(const k of ['Appartement','Maison'])for(const p of ['2025','2026_S1']){const v=x[k][p];assert(Number.isInteger(v.n)&&v.n>=0);assert.equal(v.mediane!==null,v.n>=30);if(v.mediane!==null)assert(v.mediane>0&&v.mediane<=100000);}irCount++;}}
const cad=read('runtime/cadastre-catalogue.v1.json');const ban=read('runtime/ban-bundles/catalog.json');let nbCad=0,nbBan=0;for(const [c,v] of Object.entries(cad.units)){assert(codes.has(c));assert(v.rows>0&&v.bbox?.length===4);const idx=fs.existsSync(path.join(root,'runtime',v.index))?v.index:'cadastre/'+c+'/index.json';assert(fs.existsSync(path.join(root,'runtime',idx)),'Index cadastre absent '+c);nbCad++;}for(const [c,v] of Object.entries(ban.territoires)){assert(codes.has(c));assert(v.adresses>0);assert(fs.existsSync(path.join(root,'runtime/ban-bundles',v.file||c+'.json.gz')));nbBan++;}
console.log(JSON.stringify({territoires:nav.length,seriesControlees:stats,zonesRpls:total,secteursPrix:irCount,communesIris:Object.keys(ir.statistics).length,cadastre:nbCad,ban:nbBan},null,2));

require('./check-demographie.cjs');
require('./check-population-reference.cjs');

require('./check-permis.cjs');

require('./check-programmes.cjs');

require('./check-parcelles-groupe.cjs');
require('./check-parcelle-touch.cjs');

require('./check-solaire-camera.cjs');

require('./check-dvf-address.cjs');

require('./check-solaire-align.cjs');

require("./check-patrimoine.cjs");

require("./check-iris-extended.cjs");

require("./check-historique-marche.cjs");
require("./check-historique-cerema.cjs");
require("./check-historique-cerema-tri.cjs");

require("./check-ma-position.cjs");

require("./check-camera-fullscreen.cjs");

require("./check-activites-adresse.cjs");

require("./check-demographie-iris.cjs");

require("./check-propriete-morale.cjs");
require("./check-registre-societes.cjs");

require("./check-guide.cjs");
