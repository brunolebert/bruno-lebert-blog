'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../..'),{department,validIndex,validKind,row}=require('../../cim-dvf-official.js');
const dir=path.join(root,'dvf-official'),idx=JSON.parse(fs.readFileSync(path.join(dir,'index.json'),'utf8'));
assert(validIndex(idx));assert.equal(idx.threshold,30);assert(/^[a-f0-9]{64}$/.test(idx.source_sha256));assert(/^[a-f0-9]{64}$/.test(idx.cog_sha256));assert.equal(idx.count+idx.current_without_source_row,idx.cog_count);assert.equal(idx.count+idx.historical_or_noncurrent_codes_excluded,idx.source_commune_codes);
const seen=new Set(),counts={apt:0,house:0,either:0,both:0,anomaly:0};const verified={};
for(const [dep,m] of Object.entries(idx.parts)){
 assert(/^(?:[0-9]{2,3}|2A|2B)$/.test(dep));
 const raw=fs.readFileSync(path.join(dir,dep+'.json'));assert.equal(raw.length,m.bytes);assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),m.sha256);
 const g=JSON.parse(raw);assert.equal(Object.keys(g.rows).length,m.count);
 for(const code of Object.keys(g.rows)){assert(!seen.has(code)&&department(code)===dep);seen.add(code);const r=row(idx,g,code);const apt=r.apartments[2]!==null,house=r.houses[2]!==null;counts.apt+=apt;counts.house+=house;counts.either+=apt||house;counts.both+=apt&&house;counts.anomaly+=Number(!!r.apartments[3])+Number(!!r.houses[3]);if(/^(?:57|67|68|976)/.test(code))assert(r.apartments[0]===null&&r.houses[0]===null);if(['44043','51058','13011','67482'].includes(code))verified[code]=r;}
}
assert.equal(seen.size,idx.count);assert.equal(counts.apt,idx.with_apartment_price);assert.equal(counts.house,idx.with_house_price);assert.equal(counts.either,idx.with_at_least_one_price);assert.equal(counts.both,idx.with_both_prices);assert.equal(counts.anomaly,idx.source_anomalies);
assert(!validKind([2,1000,1000,null]));assert(!validKind([10,null,1000,null]));assert(validKind([2,null,null,null]));assert(!validKind([100,100001,3050,null]));
if(idx.edition==='2026-10-21'){assert.equal(idx.count,34875);assert.equal(idx.with_at_least_one_price,15998);assert.deepEqual(verified['44043'].apartments,[83,3087,3125,null]);assert.deepEqual(verified['44043'].houses,[376,3121,3105,null]);assert.deepEqual(verified['51058'].houses,[85,null,3449,'prix_source_hors_borne']);assert(verified['13011'].houses[2]===null&&verified['67482'].houses[0]===null);}
console.log('PASS DVF agrégats officiels : '+seen.size+' communes actuelles, '+Object.keys(idx.parts).length+' fragments, '+counts.either+' communes avec au moins un prix qualifié, '+counts.anomaly+' anomalies source masquées.');
