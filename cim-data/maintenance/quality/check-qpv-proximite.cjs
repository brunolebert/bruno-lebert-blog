'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const zlib=require('node:zlib'),q=require('../../cim-couches-cartographiques.js'),proof=require('./qpv-source-proof.json'),compression=require('./qpv-compression-proof.json');
const root=process.env.QPV_DATA||'cim-data/runtime/qpv';
const square=(x,y,d)=>[[x-d,y-d],[x+d,y-d],[x+d,y+d],[x-d,y+d],[x-d,y-d]];
let g={type:'Polygon',coordinates:[square(0,0,.01),square(0,0,.002)]};
assert(!q.geometryMetric(g,[0,0]).inside);assert(Math.abs(q.geometryMetric(g,[0,0]).metres-222.39)<.1);
assert(q.geometryMetric(g,[.005,0]).inside);assert(q.geometryMetric(g,[.01,0]).boundary);
assert(Math.abs(q.geometryMetric(g,[.02,0]).metres-1111.95)<.1);
g={type:'MultiPolygon',coordinates:[[square(0,0,.01)],[square(.04,0,.01)]]};
assert(q.geometryMetric(g,[.04,0]).inside);assert(!q.geometryMetric(g,[.025,0]).inside);
assert.throws(()=>q.searchBounds([null,43],3000));assert.throws(()=>q.searchBounds([1,43],3001));
assert.equal(proof.source_features,1584);assert.deepEqual(proof.geom_diff,[]);assert.deepEqual(proof.names_diff,[]);assert.deepEqual(proof.missing,[]);
assert.equal(compression.count,55);
for(const [f,digest] of Object.entries(proof.files)){const m=compression.files[f];assert(m&&m.raw_sha256===digest);const b=fs.readFileSync(path.join(root,m.file));assert.equal(b.length,m.gzip_bytes);assert.equal(crypto.createHash('sha256').update(b).digest('hex'),m.gzip_sha256);const raw=zlib.gunzipSync(b);assert.equal(raw.length,m.raw_bytes);assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),digest,'Source à requalifier : '+f);}
const idx=JSON.parse(fs.readFileSync(path.join(root,'cim-index-spatial.json'))),features=[];assert.equal(idx.count,1584);const original=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root,'cim-index-spatial.original.json.gz'))));assert.deepEqual({...idx,files:idx.files.map(x=>({...x,file:x.file.endsWith('.gz')?x.file.slice(0,-3):x.file}))},original);
for(const meta of idx.files){const d=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root,meta.file))));assert.equal(d.rows.length,meta.count);for(const r of d.rows)features.push({geometry:JSON.parse(r[4]),properties:{code:r[0],name:r[1]},bounds:[r[5],r[7],r[6],r[8]]});}
assert.equal(new Set(features.map(x=>x.properties.code)).size,1584);const aux=JSON.parse(fs.readFileSync(path.join(root,'cim-index-source.json'))),manifest=JSON.parse(fs.readFileSync(path.join(root,'cim-manifest.json')));assert.deepEqual(manifest.files,idx.files.map(x=>x.file));assert.deepEqual(aux.shards.map(x=>({file:x.file,count:x.count,bounds:x.bbox})),idx.files.map(x=>({file:x.file,count:x.count,bounds:x.bounds})));
for(const [pt,first,metres] of [[[1.425874,43.597054],'QN03108M',530],[[4.8402,43.8405],null,null]]){
 const all=q.rankNearby(features,pt,3000);assert.equal(all[0]?.code??null,first);assert.equal(all[0]?Math.round(all[0].metres):null,metres);
 const a=q.searchBounds(pt,3000),filtered=features.filter(f=>f.bounds[0]<=a[2]&&f.bounds[2]>=a[0]&&f.bounds[1]<=a[3]&&f.bounds[3]>=a[1]);assert.deepEqual(q.rankNearby(filtered,pt,3000),all);
}
console.log('PASS QPV : 1584 codes, 54 fichiers décompressés et index identiques à la qualification ANCT, polygone, trous, multipolygone, limites, Toulouse et Eyragues');
