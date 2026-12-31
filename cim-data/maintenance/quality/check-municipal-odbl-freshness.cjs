'use strict';
const crypto=require('node:crypto');
const sources={
 montpellier:{catalog:'https://data.montpellier3m.fr/api/3/action/package_show?id=ca874786-dbf8-47cb-a51b-7a5a003dfadc',url:'https://data.montpellier3m.fr/sites/default/files/ressources/VilleMTP_MTP_Quartiers.json',hash:'ef04e61505448ff39368cb13dfe17db72917fb0b567e94e366b30f14c4000f74'},
 rennes:{catalog:'https://www.data.gouv.fr/api/1/datasets/586db278a3a7290df6f4bea8/',url:'https://data.rennesmetropole.fr/api/explore/v2.1/catalog/datasets/perimetres-des-12-quartiers-de-la-ville-de-rennes/exports/geojson',hash:'71b67296666b796193d21aa5b3f9fc455771ce0a00d3b9a7122428fd46e0141d'},
 angers:{catalog:'https://data.angers.fr/api/explore/v2.1/catalog/datasets/ccq_007',url:'https://data.angers.fr/api/explore/v2.1/catalog/datasets/ccq_007/exports/geojson',hash:'1fd2bb24af2f69e3f66604a67dc877ac9a755a26f4aeba83f6bb28765a506a5f'}
};
function qualify(name,j){const s=sources[name];if(!s)return false;if(name==='angers'){const m=j?.metas?.default;return j?.dataset_id==='ccq_007'&&j.dataset_uid==='da_kwob2f'&&m?.publisher==='Angers Loire Métropole'&&m.license==='Open Database License (ODbL)'&&m.records_count===10&&m.data_processed==='2025-11-26T12:06:46.042000+00:00';}if(name==='montpellier'){const v=j?.result;return v?.id==='ca874786-dbf8-47cb-a51b-7a5a003dfadc'&&v.license_title==='Open Data Commons Open Database License (ODbL)'&&v.resources?.some(r=>r.url===s.url);}return j?.id==='586db278a3a7290df6f4bea8'&&j.organization?.id==='580735be88ee3814295ff490'&&j.license==='odc-odbl'&&j.resources?.some(r=>r.id==='0ef593ad-0fa9-4858-92ae-ffb37d347371'&&r.url===s.url);}
function compare(name,meta,bytes){if(!qualify(name,meta))return {status:'À QUALIFIER',detail:'Source, licence ou ressource municipale modifiée.'};if(!Buffer.isBuffer(bytes)||bytes.length>3000000)return {status:'À QUALIFIER',detail:'Taille de la géométrie non conforme.'};if(crypto.createHash('sha256').update(bytes).digest('hex')!==sources[name].hash)return {status:'À QUALIFIER',detail:'Géométrie source différente ; conserver les contours certifiés jusqu’à nouvelle recette.'};return {status:'AUCUN SIGNAL',detail:'Source ODbL et octets de géométrie exacts.'};}
module.exports={sources,qualify,compare};
if(require.main===module){
 const assert=require('node:assert/strict');
 const m={result:{id:'ca874786-dbf8-47cb-a51b-7a5a003dfadc',license_title:'Open Data Commons Open Database License (ODbL)',resources:[{url:sources.montpellier.url}]}};
 const r={id:'586db278a3a7290df6f4bea8',organization:{id:'580735be88ee3814295ff490'},license:'odc-odbl',resources:[{id:'0ef593ad-0fa9-4858-92ae-ffb37d347371',url:sources.rennes.url}]};
 for(const [name,meta] of [['montpellier',m],['rennes',r]]){
  assert.equal(qualify(name,meta),true);
  assert.equal(qualify(name,{}),false);
  assert.match(compare(name,{},Buffer.alloc(1)).detail,/licence/);
  assert.match(compare(name,meta,Buffer.alloc(3000001)).detail,/Taille/);
  assert.match(compare(name,meta,Buffer.from('modified')).detail,/Géométrie source différente/);
 }
 assert.equal(qualify('unknown',m),false);
 console.log('PASS qualification fraîcheur ODbL : 11 contrôles identité, licence, ressource, taille, empreinte');
}
