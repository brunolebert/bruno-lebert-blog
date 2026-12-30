const fs=require('fs'),vm=require('vm'),zlib=require('zlib'),assert=require('assert');
const s=fs.readFileSync('candidate/cim-couches-publiques.js','utf8'), start=s.indexOf('const PALETTE='), end=s.indexOf('function init()',start);
const c={window:{}};vm.createContext(c);vm.runInContext(s.slice(start,end)+';window.rank=ranks;window.applyScale=v=>{scale={...scale,...v}};',c);
const {rank,applyScale,CIMPriceScale}=c.window,x=JSON.parse(zlib.gunzipSync(fs.readFileSync('candidate/prix-iris-statistiques.json.gz')));const t=Object.values(x.statistics['31555']).map(v=>v.Appartement['2026_S1'].mediane).filter(Number.isFinite);
assert.equal(t.length,39);const r=rank(t);assert.equal(r.limits.length,4);applyScale(r);const colors=new Set(t.map(CIMPriceScale.color));assert.equal(colors.size,5);assert.equal(CIMPriceScale.color(null),'#9ca3af');assert.equal(rank([1000]),null);assert.equal(rank([1000,2000]).palette.length,2);console.log('Toulouse',r.limits,colors.size+' classes', t.length+' secteurs');
const a=fs.readFileSync('candidate/cim-recherche-universelle.js','utf8'), i=a.indexOf(' async spatialCandidates'),j=a.indexOf('\n }\n};',i);
assert(i>=0&&j>i);
const b=JSON.parse(zlib.gunzipSync(fs.readFileSync('source/31555.json.gz')));
const c2={getBundle:async()=>b};vm.createContext(c2);
vm.runInContext('obj={'+a.slice(i,j+3)+'};',c2);
const mk=(x,y,n)=>({bbox:[x-n,y-n,x+n,y+n],geometry:{type:'Polygon',coordinates:[[[x-n,y-n],[x+n,y-n],[x+n,y+n],[x-n,y+n],[x-n,y-n]]]}})
;(async()=>{const r=await c2.obj.spatialCandidates('31555',mk(1.420249,43.655502,0.000005));assert(r.inside.some(x=>x.label.includes('8 Chemin Latéral de Rupe')));const nearby=await c2.obj.spatialCandidates('31555',mk(1.420349,43.655502,0.000005));assert(nearby.nearby.some(x=>x.label.includes('8 Chemin Latéral de Rupe')));assert(!nearby.inside.some(x=>x.label.includes('8 Chemin Latéral de Rupe')));console.log('BAN point réel, intérieur et voisin distincts : OK');
const rn=JSON.parse(zlib.gunzipSync(fs.readFileSync('source/rnic/31-00.json.gz'))).bundles['31555'];const rid=rn.byParcel['31555839AK0160'];assert.equal(rid.length,1);assert.equal(rn.rows[rid[0]][0],'5 impasse des clarines');console.log('RNIC exact à la parcelle : OK');})().catch(e=>{console.error(e);process.exit(1)});
