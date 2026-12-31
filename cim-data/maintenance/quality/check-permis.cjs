'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const root=process.env.CIM_ROOT||path.resolve('cim-data');
const A=require(path.join(root,'cim-permis.js'));
assert.deepEqual(A.scope('13205'),{comm:'13055',postal:'13005',label:'Marseille · code postal 13005'});
assert.equal(A.scope('75101').postal,'75001');assert.equal(A.scope('69381').postal,'69001');
assert.equal(A.scope('13036').postal,null);assert.equal(A.scope('2A004').comm,'2A004');assert.equal(A.scope('invalid'),null);
for(const [k,d] of Object.entries(A.catalogue)){
 const fields=['COMM','AN_DEPOT','DATE_REELLE_AUTORISATION','ADR_CODPOST_TER',d.id,d.state,'TYPE_DAU','I_EXTENSION','NB_LGT_TOT_CREES','DENOM_DEM','SIREN_DEM','LOCALITE_DEM'];
 const raw={rid:d.rid,millesime:'2026-12',dataset:{license:'fr-lo'},temporal_coverage:{end:'2026-11-30'},columns:fields.map(name=>({name}))};
 const m=A.meta(raw,k);assert(!m.fields.some(f=>/_DEM$/.test(f)));
 const q=A.url(k,m,'13205',2,1),u=new URL(q.href);assert.equal(q.start,2025);assert.equal(u.searchParams.get('COMM'),'eq:13055');assert.equal(u.searchParams.get('ADR_CODPOST_TER'),'eq:13005');assert.equal(u.searchParams.get('pageSize'),'20');assert.equal(u.searchParams.get('millesime'),'2026-12');
 const r={COMM:'13055',ADR_CODPOST_TER:'13005',[d.id]:'0130552500100',[d.state]:2,TYPE_DAU:'PC',DATE_REELLE_AUTORISATION:'2025-01-02',I_EXTENSION:true};
 const dup={...r,TYPE_DAU:'DP',DATE_REELLE_AUTORISATION:'2025-02-02'};
 const v=A.validatePage({total:3,page:1,pageSize:'20',data:[r,dup,r]},k,m,'13205',1);assert.equal(v.results.length,2);assert.equal(v.held,1);assert.equal(v.results[0].state,'Autorisé');assert(!('DENOM_DEM'in v.results[0]));
 assert.throws(()=>A.validatePage({total:1,page:1,pageSize:20,data:[{...r,COMM:'13036'}]},k,m,'13205',1),/périmètre/);
 assert.throws(()=>A.validatePage({total:1,page:1,pageSize:20,data:[{...r,ADR_CODPOST_TER:'13006'}]},k,m,'13205',1),/périmètre/);
 assert.equal(A.validatePage({total:0,page:1,pageSize:20,data:[]},k,m,'13205',1).results.length,0);
 assert.throws(()=>A.meta({...raw,dataset:{license:'unverified'}},k));
}
console.log('PASS Sitadel : quatre sources, géographie, licence, états, pagination, champs publics uniquement, doublons et absence.');
