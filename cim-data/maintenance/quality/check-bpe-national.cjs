'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto');
const root=process.env.CIM_ROOT||path.resolve('cim-data'),dir=path.join(root,'bpe');
const read=p=>JSON.parse(fs.readFileSync(p)),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const bpe=require(path.resolve(root,'cim-bpe.js')),idx=read(path.join(dir,'index-spatial.json')),legacy=read(path.join(dir,'catalogue.json'));
const vendorDir=path.join(root,'vendor','fflate-0.8.2'),vendor=read(path.join(vendorDir,'MANIFEST.json'));
assert.equal(vendor.version,'0.8.2');assert.equal(vendor.license,'MIT');for(const [file,m] of Object.entries(vendor.files)){assert.equal(path.basename(file),file);const b=fs.readFileSync(path.join(vendorDir,file));assert.equal(b.length,m.bytes);assert.equal(sha(b),m.sha256);}
const fflate=require(path.join(vendorDir,'fflate.min.js'));
assert.equal(idx.schema,'cim-bpe-index-2');assert(fs.statSync(path.join(dir,'index-spatial.json')).size<100000,'Index trop lourd pour le chargement à la demande');assert.equal(idx.edition,legacy.edition);assert.equal(idx.source_sha256,legacy.source_sha256);assert.deepEqual(idx.types,legacy.types);assert.equal(idx.legacy_sha256,sha(fs.readFileSync(path.join(dir,'catalogue.json'))));
const scope=new Map(),bound=t=>bpe.validBounds(t);const scopes=idx.scope_files;assert(scopes.length>0&&scopes.length<50);
for(const f of scopes){assert(/^scope-national\/[0-9]{2}\.json\.gz$/.test(f.file));const raw=fs.readFileSync(path.join(dir,f.file));assert.equal(sha(raw),f.sha256);const rows=JSON.parse(zlib.gunzipSync(raw));assert.equal(rows.length,f.count);for(const r of rows){assert.equal(r.length,5);const [code,...bbox]=r;assert(/^[0-9A-Z]{5}$/.test(code)&&bound(bbox)&&!scope.has(code));scope.set(code,bbox);}}
assert.equal(scope.size,idx.scope_count);
const groups=new Map(),all=new Map(),counts={};let points=0,bytes=0;
const union=items=>[Math.min(...items.map(x=>x[0])),Math.min(...items.map(x=>x[1])),Math.max(...items.map(x=>x[2])),Math.max(...items.map(x=>x[3]))];
const allowedNames=new Set(['public','securite','ecoles','hopitaux','transports','culture']);
for(const [file,m] of Object.entries(idx.groups)){
 assert(/^(?:[0-9]{2,3}|2A|2B)-[0-9]{2}\.json\.gz$/.test(file));const raw=fs.readFileSync(path.join(dir,file));bytes+=raw.length;assert.equal(sha(raw),m.sha256);assert.equal(raw.length,m.bytes);
 const decoded=zlib.gunzipSync(raw);assert(Buffer.from(fflate.gunzipSync(raw)).equals(decoded),'Décompression de secours différente : '+file);
 const g=JSON.parse(decoded);assert.equal(g.schema,'cim-bpe-group-1');assert.equal(g.edition,idx.edition);assert.deepEqual(Object.keys(g.meta).sort(),Object.keys(g.territoires).sort());assert.equal(Object.keys(g.meta).length,m.territories);assert.deepEqual(union(Object.values(g.meta).map(x=>x.bbox)),m.bbox);
 let groupPoints=0;
 for(const [code,t] of Object.entries(g.meta)){
  assert(!all.has(code)&&scope.has(code));assert.deepEqual(t.bbox,scope.get(code));const rows=g.territoires[code];assert.equal(rows.length,t.count);assert(rows.length>0);
  const per={};for(const r of rows){assert.equal(r.length,4);const [type,x,y,name]=r,c=idx.types[type]?.category;assert(c&&Number.isFinite(x)&&Number.isFinite(y)&&typeof name==='string'&&name.length<=120&&x>=t.bbox[0]-.00201&&x<=t.bbox[2]+.00201&&y>=t.bbox[1]-.00201&&y<=t.bbox[3]+.00201);if(!allowedNames.has(c))assert.equal(name,'','Nom individuel non autorisé');per[c]=(per[c]||0)+1;counts[c]=(counts[c]||0)+1;}
  assert.deepEqual(per,t.categories);all.set(code,{...t,file});groupPoints+=rows.length;
 }
 assert.equal(groupPoints,m.points);points+=groupPoints;groups.set(file,g);
}
assert.equal(all.size,idx.territory_count);assert.equal(points,idx.counts.published_markers);assert.deepEqual(counts,idx.by_category);assert.equal(Object.keys(legacy.territoires).length,idx.legacy_count);
let legacyPoints=0;for(const [code,t] of Object.entries(legacy.territoires)){assert.deepEqual(all.get(code),t,'Référence historique modifiée');legacyPoints+=t.count;}assert.equal(legacyPoints,legacy.counts.published_markers);
assert.equal(fs.readdirSync(dir).filter(x=>x.endsWith('.json.gz')).length,groups.size,'Lot orphelin');
assert(!bpe.smallBounds([-5,41,9,51]));assert(bpe.smallBounds([-1.3,47.07,-1.26,47.1],true));assert(!bpe.validBounds([NaN,0,1,1]));assert.equal(bpe.selectGroups(idx,[0,0,.01,.01]).length,0);
let maxGroups=0;
for(const [code,m] of all){const p=[(m.bbox[0]+m.bbox[2])/2,(m.bbox[1]+m.bbox[3])/2],b=[p[0]-.065,p[1]-.065,p[0]+.065,p[1]+.065],s=bpe.selectGroups(idx,b);assert(s.some(([f])=>f===m.file),'Sélection spatiale perdue '+code);maxGroups=Math.max(maxGroups,s.length);}
assert(maxGroups<=12,'Trop de lots simultanés');
function nearest(p,r){const b=bpe.radiusBounds(p,r),a=new Set(['commerces','sante','ecoles','public','transports']);let rows=[],covered=0;const selected=bpe.selectGroups(idx,b);for(const [f,m] of selected){const part=bpe.groupPoints(groups.get(f),m,idx,b,a);rows.push(...part.out);covered+=part.covered;}return {p,covered,groups:selected.map(([f])=>f),nearest:bpe.nearestByType(rows,p,r).map(x=>[x.label,x.point?Math.round(x.point.metres):null])};}
const results=[nearest([-1.282617,47.08786],1000),nearest([1.425874,43.597054],1000),nearest([4.83,43.84],1000),nearest([2.35,48.85],1000),nearest([55.45,-20.88],1000)];
assert(results.every(x=>x.covered>0));assert(all.has('44043'));assert(all.has('97411'));
if(idx.edition==='2025-12-2026'){
 assert.equal(all.get('44043').count,103);assert.equal(all.get('13036').count,30);const t=Object.fromEntries(results[1].nearest);assert.equal(t['Pharmacie'],124);assert.equal(t['Boulangerie'],94);assert.equal(t['Alimentation'],84);
 assert(results[0].nearest.some(([name,metres])=>name==='Boulangerie'&&metres!==null));
}
console.log(JSON.stringify({scope:scope.size,covered:all.size,points,legacyPoints,groups:groups.size,bytes,indexBytes:fs.statSync(path.join(dir,'index-spatial.json')).size,maxGroups,results},null,2));
