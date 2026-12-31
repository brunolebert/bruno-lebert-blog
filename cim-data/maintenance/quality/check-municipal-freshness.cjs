'use strict';
const assert=require('node:assert/strict');
const toulouseURL='https://data.toulouse-metropole.fr/api/explore/v2.1/catalog/datasets/secteurs-de-democratie-locale';
const niceID='611dc9317297de1313ef6a59',niceResource='6b1c344b-727c-4582-a434-84ef8a95a162';
function compareToulouse(x){
 const m=x?.metas?.default;
 if(x?.dataset_id!=='secteurs-de-democratie-locale'||x.dataset_uid!=='da_n8igtv'||m?.publisher!=='Mairie de Toulouse'||m.license!=='Licence Ouverte v2.0 (Etalab)'||m.records_count!==20||m.modified!=='2026-12-29T08:02:05+00:00'||m.data_processed!=='2026-12-29T08:02:05+00:00')return {status:'À QUALIFIER',detail:'Identité, licence, nombre de quartiers ou édition modifiés ; garder les contours actuels.'};
 return {status:'AUCUN SIGNAL',detail:'20 quartiers, source municipale 29/12/2026, identité/licence inchangées.'};
}
function compareNice(x){
 const r=x?.resources?.find(y=>y.id===niceResource);
 if(x?.id!==niceID||x.organization?.id!=='59aea226c751df38f3f6834b'||x.license!=='lov2'||x.last_modified!=='2021-09-15T00:00:00+00:00'||r?.title!=='ig_territoire.geojson'||r.last_modified!=='2021-08-18T00:00:00+00:00'||r.extras?.['analysis:checksum']!=='908dd5408d851fe633201dc67943408d3b19ce17')return {status:'À QUALIFIER',detail:'Identité, licence, édition ou empreinte de la ressource modifiées ; garder les contours actuels.'};
 return {status:'AUCUN SIGNAL',detail:'Six territoires, ressource 18/08/2021, empreinte catalogue inchangée ; vérifier toute nouvelle nomenclature municipale.'};
}
module.exports={toulouseURL,niceID,compareToulouse,compareNice};
if(require.main===module){
 const t={dataset_id:'secteurs-de-democratie-locale',dataset_uid:'da_n8igtv',metas:{default:{publisher:'Mairie de Toulouse',license:'Licence Ouverte v2.0 (Etalab)',records_count:20,modified:'2026-12-29T08:02:05+00:00',data_processed:'2026-12-29T08:02:05+00:00'}}};
 const n={id:niceID,organization:{id:'59aea226c751df38f3f6834b'},license:'lov2',last_modified:'2021-09-15T00:00:00+00:00',resources:[{id:niceResource,title:'ig_territoire.geojson',last_modified:'2021-08-18T00:00:00+00:00',extras:{'analysis:checksum':'908dd5408d851fe633201dc67943408d3b19ce17'}}]};
 assert.equal(compareToulouse(t).status,'AUCUN SIGNAL');assert.equal(compareNice(n).status,'AUCUN SIGNAL');
 for(const k of ['license','modified','records_count','publisher']){let y=structuredClone(t);y.metas.default[k]='change';assert.equal(compareToulouse(y).status,'À QUALIFIER');}
 for(const k of ['license','last_modified']){let y=structuredClone(n);y[k]='change';assert.equal(compareNice(y).status,'À QUALIFIER');}
 assert.equal(compareNice({...n,resources:[]}).status,'À QUALIFIER');assert.equal(compareNice({...n,resources:[{...n.resources[0],extras:{}}]}).status,'À QUALIFIER');
 console.log('PASS découpages municipaux : provenance et détection de nouvelle édition (10 cas)');
}
