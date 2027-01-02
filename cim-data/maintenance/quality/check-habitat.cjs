'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib');
const root=path.resolve(__dirname,'../..'),{department,abcCode,isParent,validIndex,validRent,row,monthlyRent}=require('../../cim-habitat.js'),scopeNames=['commune','maille','EPCI'],types=['app','app12','app3','mai'];
for(const type of ['abc','loyers']){
 const dir=path.join(root,'habitat',type),c=JSON.parse(fs.readFileSync(path.join(dir,'index.json'),'utf8'));assert(validIndex(c,type));const seen=new Set(),zones={},counts=Object.fromEntries(types.map(k=>[k,{scope:{},caution:{}}])),examples={};
 for(const [dep,m] of Object.entries(c.parts)){
  assert(/^(?:[0-9]{2,3}|2A|2B)$/.test(dep));const raw=fs.readFileSync(path.join(dir,dep+'.json.gz'));assert.equal(raw.length,m.bytes);assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),m.sha256);const plain=zlib.gunzipSync(raw);assert.equal(crypto.createHash('sha256').update(plain).digest('hex'),m.uncompressed_sha256);
  const g=JSON.parse(plain);assert.equal(Object.keys(g.rows).length,m.rows);
  for(const code of Object.keys(g.rows)){
   assert(!seen.has(code)&&department(code)===dep);seen.add(code);const v=row(c,g,code,type);
   if(type==='abc'){zones[v.zone]=(zones[v.zone]||0)+1;}
   else for(let i=0;i<4;i++){const r=v.types[i],t=counts[types[i]],scope=scopeNames[r[3]];assert.equal(monthlyRent(r,v.surfaces[i]),Math.floor((r[0]*v.surfaces[i]+50)/100));t.scope[scope]=(t.scope[scope]||0)+1;for(const [bit,key] of [[1,'local_n_lt_30'],[2,'r2_lt_05'],[4,'interval_wider_than_estimate']])if(r[7]&bit)t.caution[key]=(t.caution[key]||0)+1;}
   if(['13036','13011','13055','13205','75056','75101','69123','69381','67482','44043'].includes(code))examples[code]=v;
  }
 }
 assert.equal(seen.size,c.rows);
 if(type==='abc'){
  assert.deepEqual(zones,c.zone_counts);assert(!seen.has('13205')&&!seen.has('75101')&&!seen.has('69381'));
  if(c.edition==='26 juin 2026'){assert.equal(c.rows,34875);assert.equal(examples['13036'].zone,'B1');assert.equal(examples['13011'].zone,'B1');assert.equal(examples['13055'].zone,'A');assert.equal(examples['75056'].zone,'A bis');}
 }else{
  assert.deepEqual(counts,c.counts);assert(!seen.has('13055')&&!seen.has('75056')&&!seen.has('69123'));assert(seen.has('13205')&&seen.has('75101')&&seen.has('69381'));assert(!seen.has('97601'));
  if(c.edition==='2025'){assert.equal(c.rows,34900);assert.deepEqual(examples['13036'].types[0].slice(0,5),[1235,1016,1503,0,268]);assert.equal(examples['13011'].types[0][3],1);assert.equal(examples['13011'].types[3][4],3);assert.equal(examples['13205'].types[0][0],1625);assert.equal(examples['75101'].types[0][0],3538);}
 }
 console.log('PASS habitat '+type+' : '+seen.size+' codes, '+Object.keys(c.parts).length+' fragments SHA256 vérifiés.');
}
for(const [a,b] of [['13201','13055'],['13216','13055'],['75120','75056'],['69381','69123'],['13036','13036'],['2A004','2A004']])assert.equal(abcCode(a),b);assert(isParent('13055')&&!isParent('13205'));assert(!validRent([1000,1200,1100,0,2,100,700,1]));

assert.equal(monthlyRent([1235,1016,1503,0,268,268,800,0],52),642);assert.equal(monthlyRent([1125,900,1500,0,100,100,800,0],92),1035);assert.equal(monthlyRent([1235,1016,1503,0,268,268,800,0],0),null);assert.equal(monthlyRent([1235,1016,1503,0,268,268,800,0],500),null);assert.equal(monthlyRent([1235,1016,1503,0,268,268,800,0],52.5),null);assert.equal(monthlyRent([1000,1200,1100,0,2,100,700,1],52),null);console.log('PASS repères mensuels types : tous montants et bornes, sans extrapolation de surface.');
