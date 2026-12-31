'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.CIM_ROOT||path.resolve('cim-data'),m=require(path.resolve(root,'cim-municipal-prices.js')),dir=path.join(root,'decoupages-municipaux-odbl');
const g=JSON.parse(fs.readFileSync(path.join(dir,'angers-contours.geojson'))),s=JSON.parse(fs.readFileSync(path.join(dir,'angers-prix.json')));
const d=m.validate('49007',m.joinOdbl('49007',g,s));assert.equal(d.features.length,10);assert.equal(m.cuts(d.features,'Appartement','2026_S1').n,8);for(const [pe,expected] of [['2025',2311],['2026_S1',1049]]){assert.equal(s.audit[pe].assigned,expected);assert.equal(d.features.reduce((n,f)=>n+m.value(f,'Appartement',pe).n+m.value(f,'Maison',pe).n,0),expected);}
assert.equal(m.value(d.features.find(f=>f.properties.source_id==='9'),'Appartement','2026_S1').mediane,3336.74);
assert.equal(m.value(d.features.find(f=>f.properties.source_id==='1'),'Appartement','2026_S1').mediane,null);
let bad=structuredClone(s);delete bad.statistics['9'];assert.throws(()=>m.joinOdbl('49007',g,bad));bad=structuredClone(s);bad.metadata.licence='unknown';assert.throws(()=>m.joinOdbl('49007',g,bad));
const {qualify,compare}=require('./check-municipal-odbl-freshness.cjs');
const meta={dataset_id:'ccq_007',dataset_uid:'da_kwob2f',metas:{default:{publisher:'Angers Loire Métropole',license:'Open Database License (ODbL)',records_count:10,data_processed:'2025-11-26T12:06:46.042000+00:00'}}};
assert(qualify('angers',meta));assert(!qualify('angers',{}));assert.match(compare('angers',meta,Buffer.from('modified')).detail,/Géométrie source différente/);assert.match(compare('angers',meta,Buffer.alloc(3000001)).detail,/Taille/);
console.log('PASS Angers : 10 quartiers, données agrégées 40 cellules, ODbL séparée, fraîcheur et échantillon insuffisant');
