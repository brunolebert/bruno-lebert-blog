'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {department,validIndex,row,fmtPrice}=require('../../cim-ecln.js');
const root=path.resolve(__dirname,'../..'),j=JSON.parse(fs.readFileSync(path.join(root,'ecln/departements.json'),'utf8'));
assert(validIndex(j));assert(/^[a-f0-9]{64}$/.test(j.source_sha256));assert(j.license.includes('Licence Ouverte'));let cells=0,secrets=0,zeros=0;
for(const [dep,d] of Object.entries(j.departements)){assert(row(j,dep+'000'));for(const t of Object.values(d.periods))for(const a of Object.values(t)){assert.equal(a.length,6);cells+=a.length;secrets+=a.slice(4).filter(x=>x==='secret').length;zeros+=a.slice(0,4).filter(x=>x===0).length;}}
assert.equal(cells,96*5*3*6);assert(secrets>0&&zeros>0);
for(const [code,dep] of [['13205','13'],['13036','13'],['75101','75'],['69381','69'],['44109','44'],['2A004','2A'],['97105','971']])assert.equal(department(code),dep);
assert.equal(row(j,'97105'),null);assert.equal(row(j,'97601'),null);
if(j.latest==='2026-T3'){
 const m=row(j,'13036').data[j.latest];assert.deepEqual(m.all,[506,413,81,3065,4858,null]);assert.equal(m.collectif[4],4832);assert.equal(m.individuel[5],521013);
 const p=row(j,'75101').data[j.latest];assert.equal(p.all[4],'secret');assert.equal(p.collectif[4],15138);assert.equal(p.individuel[5],'secret');
 const c=row(j,'2A004').data[j.latest].individuel;assert.deepEqual(c,[0,0,0,0,null,null]);assert(!fmtPrice(c[4],'€/m²').includes('0 €'));
}
assert(fmtPrice('secret','€/m²').includes('secret statistique'));
console.log('PASS ECLN : '+cells+' valeurs, 96 départements, 5 trimestres, trois types, '+secrets+' prix sous secret, '+zeros+' effectifs nuls réellement publiés.');
