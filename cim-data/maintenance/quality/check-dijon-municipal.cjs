'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const catalog='https://ckan2.data.arnia-bfc.fr/api/3/action/package_show?id=ateliers_de_quartiers_de_dijon';
const source='https://ckan2.data.arnia-bfc.fr/dataset/8e39eea1-603a-4ad5-a937-8cc592b840a7/resource/c4c29806-ceb7-4ab6-ad73-a44ac8c1477b/download/query.geojson';
const h='6187782af5966379643d19c09ac0b01158a41ffb433b4b0ee37e9d737dbc9682';
function metadataOK(j){const d=j?.result;return d?.id==='8e39eea1-603a-4ad5-a937-8cc592b840a7'&&d?.organization?.id==='b9064ca3-c19c-45d7-813b-62871c2b690d'&&d.license_id==='lov2'&&d.resources?.some(r=>r.id==='c4c29806-ceb7-4ab6-ad73-a44ac8c1477b'&&r.url===source&&r.last_modified==='2026-12-15T15:16:49.824736');}
function compare(meta,b){if(!metadataOK(meta))return {status:'À QUALIFIER',detail:'Source, licence ou ressource modifiée.'};if(!Buffer.isBuffer(b)||b.length>3000000)return {status:'À QUALIFIER',detail:'Géométrie trop volumineuse.'};if(crypto.createHash('sha256').update(b).digest('hex')!==h)return {status:'À QUALIFIER',detail:'Empreinte de la source modifiée.'};return {status:'AUCUN SIGNAL',detail:'Source et contours exacts.'};}
module.exports={catalog,source,metadataOK,compare};
if(require.main===module){
 const root=process.env.CIM_ROOT||path.resolve('cim-data'),m=require(path.resolve(root,'cim-municipal-prices.js'));
 const d=m.validate('21231',JSON.parse(fs.readFileSync(path.join(root,'decoupages-municipaux/dijon-markets-candidate.json'))));assert.equal(d.features.length,9);assert.equal(m.cuts(d.features,'Appartement','2026_S1').n,8);for(const [pe,expected] of [['2025',3210],['2026_S1',1342]])assert.equal(d.features.reduce((n,f)=>n+m.value(f,'Appartement',pe).n+m.value(f,'Maison',pe).n,0),expected);
 assert.equal(m.value(d.features.find(f=>f.properties.source_id==='6'),'Appartement','2026_S1').mediane,3000);assert.equal(m.value(d.features.find(f=>f.properties.source_id==='2'),'Appartement','2026_S1').mediane,null);
 for(const f of d.features){assert(!('ELU_QUARTIER' in f.properties));assert.equal(f.properties.source_edition,'2026-12-15');}
 const meta={result:{id:'8e39eea1-603a-4ad5-a937-8cc592b840a7',organization:{id:'b9064ca3-c19c-45d7-813b-62871c2b690d'},license_id:'lov2',resources:[{id:'c4c29806-ceb7-4ab6-ad73-a44ac8c1477b',url:source,last_modified:'2026-12-15T15:16:49.824736'}]}};
 assert(metadataOK(meta));assert(!metadataOK({}));assert.equal(compare(meta,Buffer.from('changed')).status,'À QUALIFIER');
 console.log('PASS Dijon : 9 ateliers, 36 cellules, source/licence, absence, aucun attribut personnel');
}
