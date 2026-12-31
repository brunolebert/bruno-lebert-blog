'use strict';
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=process.env.CIM_ROOT||path.resolve('cim-data');
const {referenceRow}=require(path.join(root,'cim-demographie.js'));
const gz=fs.readFileSync(path.join(root,'demographie','population-2025.json.gz'));
assert.equal(crypto.createHash('sha256').update(gz).digest('hex'),'d5221d4e6209256ec7a7d2574ffd8e22bffd2ddf18bd467635451c128669a5e8');
const x=JSON.parse(zlib.gunzipSync(gz));assert.equal(Object.keys(x.rows).length,34903);
const base=new Set();for(const k of Object.keys(x.rows))assert(Number.isSafeInteger(referenceRow(x,k)));
const i=JSON.parse(fs.readFileSync(path.join(root,'demographie','index.json')));
for(const p of Object.values(i.parts)){const old=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root,'demographie',p.file))));for(const c of Object.keys(old.rows)){assert(!base.has(c));base.add(c);assert(Object.hasOwn(x.rows,c));}}
assert.equal(base.size,Object.keys(x.rows).length);
for(const [c,p] of Object.entries({'13036':4393,'13205':46005,'75101':14383,'69381':27712,'13055':891244,'75056':2089752,'69123':518921,'33063':272596,'44109':331105}))assert.equal(referenceRow(x,c),p);
for(const [c,first,last] of [['13055',13201,13216],['75056',75101,75120],['69123',69381,69389]])assert.equal(referenceRow(x,c),Array.from({length:last-first+1},(_,n)=>referenceRow(x,String(first+n))).reduce((a,b)=>a+b,0));
assert.equal(referenceRow(x,'99999'),null);assert.throws(()=>referenceRow({...x,edition:'2023'},'13036'));assert.throws(()=>referenceRow({...x,rows:{'13036':-1}},'13036'));
console.log('PASS populations de référence 2025 : 34 903 territoires, cohérence RP2023, 45 arrondissements, agrégats, absence et schéma invalide');
