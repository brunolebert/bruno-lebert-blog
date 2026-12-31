const assert=require('node:assert/strict'),fs=require('fs'),zlib=require('zlib'),crypto=require('crypto'),path=require('path');
const root=process.env.CIM_ROOT||path.resolve('cim-data'), data=path.join(root,'demographie');
const {validIndex,row,arm}=require(path.join(root,'cim-demographie.js'));
const idx=JSON.parse(fs.readFileSync(path.join(data,'index.json')));
assert(validIndex(idx));let total=0,ages=0,pcs=0,income=0,all={};const seen=new Set();
for(const [key,meta] of Object.entries(idx.parts)){
 const content=fs.readFileSync(path.join(data,meta.file));assert.equal(crypto.createHash('sha256').update(content).digest('hex'),meta.sha256);
 const g=JSON.parse(zlib.gunzipSync(content));assert.equal(Object.keys(g.rows).length,meta.count);
 for(const c of Object.keys(g.rows)){assert(c.startsWith(key));assert(!seen.has(c));seen.add(c);const x=row(idx,g,c);total++;ages+=x.age!==null;pcs+=x.pcs!==null;income+=x.income!==null;all[c]=x;}
}
assert.equal(total,idx.territories);assert.equal(ages,idx.published_age);assert.equal(pcs,idx.published_pcs);assert.equal(income,idx.published_income);
assert.equal(Object.keys(all).filter(arm).length,45);
assert.equal(all['13205'].age,38.9);assert.equal(all['13205'].income,22890);
assert.equal(all['75101'].income,39320);assert.equal(all['69381'].income,28810);
assert.equal(all['13036'].age,46);assert.equal(all['13036'].income,26850);assert.equal(all['13011'].pcs,null);
assert.equal(all['13011'].income,29250);assert.equal(all['56186'].income,28220);
for(const c of ['13205','75101','69381','44109','33063','67482','13035','13011','13038','75056','69123'])assert(all[c]);
assert(Object.values(all).some(r=>r.income===null));assert(Object.values(all).some(r=>r.age===null));
assert.throws(()=>row(idx,{schema:1,geography:idx.geography,rows:{'13205':[1,99,[10,10,10,10,10,10],null,null,0]}},'13205'),/incohérents/);
assert.equal(row(idx,{schema:1,geography:idx.geography,rows:{}},'99999'),null);
console.log(JSON.stringify({total,ages,pcs,income,arr:45,tests:'all records, source hash, known values, missing, invalid schema PASS'}));
