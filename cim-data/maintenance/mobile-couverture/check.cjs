'use strict';
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const loc=process.argv[2]||path.join(__dirname,'../../mobile-couverture');
const f=require('../../cim-mobile-couverture.js'),index=f.validateIndex(JSON.parse(fs.readFileSync(path.join(loc,'index.json'))));const cache=new Map();
for(const [key,m] of Object.entries(index.groups)){const bytes=fs.readFileSync(path.join(loc,m.file));assert.equal(bytes.length,m.bytes);assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),m.sha256);const group=zlib.gunzipSync(bytes),[gx,gy]=key.split('-').map(Number);f.readCell(group,{gx,gy,offset:0});}
function value(p){const k=p.gx+'-'+p.gy,m=index.groups[k];if(!m)return [0,0,0,0];if(!cache.has(k))cache.set(k,zlib.gunzipSync(fs.readFileSync(path.join(loc,m.file))));return f.readCell(cache.get(k),p);}
for(const [lon,lat,x,y] of JSON.parse(fs.readFileSync(path.join(__dirname,'projection-witnesses.json')))){const [xx,yy]=f.lambert(lon,lat);assert(Math.hypot(xx-x,yy-y)<0.001);}
const ops=['OF','BOUY','FREE','SFR0'];let n=0;
for(let i=0;i<ops.length;i++){const j=JSON.parse(fs.readFileSync(path.join(__dirname,ops[i]+'-proof.json')));for(const w of j.witnesses){const col=Math.floor(w.x/50),row=Math.floor((7200000-w.y)/50),p={gx:Math.floor(col/800),gy:Math.floor(row/800),offset:(row%800)*800+col%800};assert.equal(value(p)[i],w.class);n++;}}
const diff=JSON.parse(fs.readFileSync(path.join(__dirname,'different-witness.json')));assert.deepEqual(value(f.locate([diff.lon,diff.lat])),diff.classes);
assert.deepEqual(value(f.locate([4.839669235,43.84299095])),[3,3,3,3]);assert.deepEqual(value(f.locate([5.397333,43.295508])),[3,3,3,3]);assert(!f.metropolitan('97411'));assert.throws(()=>f.readCell(new Uint8Array(8),{gx:0,gy:0,offset:0}));console.log('PASS '+Object.keys(index.groups).length+' groupes exacts, '+n+' témoins de classes ARCEP, projection, cas Alpilles différencié et DROM exclu.');
