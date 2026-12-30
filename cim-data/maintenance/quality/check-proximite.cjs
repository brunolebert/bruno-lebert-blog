const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const root=process.env.CIM_ROOT||path.resolve('cim-data');
const bpe=require(path.resolve(root,'cim-bpe.js')),ui=require(path.resolve(root,'cim-proximite.js'));
const p=[1.425874,43.597054],point=(type,lon,lat,name='')=>({type,lon,lat,name});
const points=[point('B207',p[0]+.001,p[1]),point('B207',p[0]+.0001,p[1]),point('D307',p[0]+.2,p[1]),point('D265',p[0],p[1]),point('UNKNOWN',p[0],p[1])];
assert(Math.abs(bpe.distanceM([0,0],[0,1])-111195)<2);
assert.equal(bpe.distanceM(p,p),0);
const r=bpe.nearestByType(points,p,1000);assert.equal(r.length,9);assert.equal(r.find(x=>x.label==='Boulangerie').point.lon,p[0]+.0001);assert.equal(r.find(x=>x.label==='Pharmacie').point,null);assert.equal(r.find(x=>x.label==='Médecin généraliste').point.metres,0);
assert(bpe.radiusBounds(p,1000)[0]<p[0]);assert.throws(()=>bpe.radiusBounds([null,43],1000));assert.throws(()=>bpe.radiusBounds(p,1500));assert.equal(ui.pointOf({longitude:null,latitude:43}),null);assert.equal(ui.pointOf({longitude:'',latitude:43}),null);assert.equal(ui.pointOf({longitude:true,latitude:43}),null);assert.deepEqual(ui.pointOf({longitude:1,latitude:43},{longitude:2,latitude:42}),[2,42]);assert.equal(ui.distanceLabel(0),'moins de 10 m');assert.equal(ui.distanceLabel(124.34),'120 m');assert.equal(ui.distanceLabel(1400),'1,4 km');
const cat=JSON.parse(fs.readFileSync(path.join(root,'bpe/catalogue.json'))),groups=new Map();
for(const [code,m] of Object.entries(cat.territoires)){if(!groups.has(m.file))groups.set(m.file,JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root,'bpe',m.file)))));assert.equal(groups.get(m.file).edition,cat.edition);assert.equal(groups.get(m.file).territoires[code].length,m.count);}
let checks=0;
for(const [code,m] of Object.entries(cat.territoires)){
 const center=[(m.bbox[0]+m.bbox[2])/2,(m.bbox[1]+m.bbox[3])/2],bounds=bpe.radiusBounds(center,1000),g=groups.get(m.file),all=bpe.pick(g,code,bounds,new Set(['commerces','sante','ecoles','public','transports']),cat.types),res=bpe.nearestByType(all,center,1000);assert.equal(res.length,9);
 for(const q of res)if(q.point)assert(q.point.metres<=1000);
 checks++;
}
const bounds=bpe.radiusBounds(p,1000),active=new Set(['commerces','sante','ecoles','public','transports']);let all=[];
for(const [code,m] of Object.entries(cat.territoires))if(bpe.intersects(m.bbox,bounds))all.push(...bpe.pick(groups.get(m.file),code,bounds,active,cat.types));
const actual=bpe.nearestByType(all,p,1000);
if(cat.edition==='2025-12-2026'){
 const lookup=new Map(actual.map(x=>[x.label,x.point]));
 assert.equal(Math.round(lookup.get('Pharmacie').metres),124);assert.equal(Math.round(lookup.get('Boulangerie').metres),94);assert.equal(Math.round(lookup.get('Alimentation').metres),84);assert.equal(Math.round(lookup.get('École maternelle ou primaire').metres),202);
}
console.log('Proximité BPE : '+checks+' territoires, cas limites et témoin réel Toulouse validés ; édition '+cat.edition);
