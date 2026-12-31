'use strict';
const fs=require('node:fs'),z=require('node:zlib'),assert=require('node:assert/strict'),crypto=require('node:crypto'),m=require('../../cim-departements.js');
const root=process.env.CIM_ROOT||'cim-data';
const data=JSON.parse(fs.readFileSync(root+'/dvf-official/departements.json'));
const bytes=fs.readFileSync(root+'/prix-departements/contours-1000m.geojson.gz'),geo=JSON.parse(z.gunzipSync(bytes));assert(m.validate(data,geo));
assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),'10c9809f4a10f74394f6759c3d9c2292527889308942782afc5a18988c85e99a');assert.equal(geo.features.length,109);assert.equal(Object.keys(data.rows).length,101);
const index=JSON.parse(fs.readFileSync(root+'/dvf-official/index.json'));assert.equal(data.edition,index.edition);assert.equal(data.resource_id,index.resource_id);assert.equal(data.period_start,index.period_start);assert.equal(data.period_end,index.period_end);
for(const k of ['Appartement','Maison']){const r=m.ranges(data.rows,k);assert.equal(r.cuts.length,4);assert(r.n>=90&&r.n<=101);assert.equal(m.colorFor(null,r.cuts),'#9ca3af');assert.equal(m.colorFor(r.cuts[0]-1,r.cuts),'#15966c');assert.equal(m.colorFor(r.cuts[3],r.cuts),'#dc514d');}
if(data.edition==='2026-10-21'){assert.equal(m.val(data.rows['75'],'Appartement'),10116);assert.equal(m.val(data.rows['13'],'Appartement'),3275);assert.equal(m.val(data.rows['13'],'Maison'),4162);assert.equal(m.val(data.rows['67'],'Maison'),null);assert.deepEqual(data.national,[[1961065,4187,3374],[2415467,2596,2143]]);}
console.log('PASS France : repères départementaux, classes de prix distinctes, 101 codes + 8 COM sans prix, source et période identiques à DVF officiel');
