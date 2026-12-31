'use strict';
const crypto=require('node:crypto');
const catalog='https://data.lillemetropole.fr/geonetwork/srv/api/records/limite-des-quartiers-de-lille-et-de-ses-communes-associees?format=xml';
const source='https://data.lillemetropole.fr/geoserver/ogc/features/v1/collections/ville_lille:limite_des_quartiers_de_lille_et_de_ses_communes_associees/items?limit=100&f=application%2Fgeo%2Bjson';
const h='51fe15c95213195a087577ea644159d325bd14279d9637af9c21e4b85b1ba4e2';
function metadataOK(s){return typeof s==='string'&&s.includes('Licence Ouverte v2.0 (Etalab)')&&s.includes('Ville de Lille')&&s.includes('2020-12-02T15:06:28+00:00')&&s.includes('ville_lille:limite_des_quartiers_de_lille_et_de_ses_communes_associees');}
function geometryHash(s){if(s?.type!=='FeatureCollection'||s.numberMatched!==12||s.numberReturned!==12||s.features?.length!==12)throw Error('Couverture modifiée');return crypto.createHash('sha256').update(JSON.stringify(s.features.map(f=>({code:String(f.properties.code_quar),commune:f.properties.commune,nom:f.properties.quartier,code_com:f.properties.code_com,code_post:f.properties.code_post,geometry:f.geometry})).sort((a,b)=>a.code.localeCompare(b.code,'en')))).digest('hex');}
function compare(meta,data){try{if(!metadataOK(meta))throw Error('Source ou licence modifiée');if(geometryHash(data)!==h)throw Error('Contenu géographique modifié');return {status:'AUCUN SIGNAL',detail:'12 zones, licence et contours inchangés.'};}catch(e){return {status:'À QUALIFIER',detail:e.message+' ; conserver les contours certifiés.'};}}
module.exports={catalog,source,metadataOK,geometryHash,compare};
if(require.main===module){
 const assert=require('node:assert/strict');
 const m='Licence Ouverte v2.0 (Etalab) Ville de Lille 2020-12-02T15:06:28+00:00 ville_lille:limite_des_quartiers_de_lille_et_de_ses_communes_associees';
 assert(metadataOK(m));assert(!metadataOK(m.replace('Licence Ouverte','other')));assert(!metadataOK(m.replace('2020-12-02','2021-01-01')));assert.equal(compare(m,{}).status,'À QUALIFIER');assert.equal(compare('',{}).status,'À QUALIFIER');
 const fs=require('node:fs'),path=require('node:path');
 const f=JSON.parse(fs.readFileSync(path.join(__dirname,'../../decoupages-municipaux/lille-markets-candidate.json')));
 const v=require('../../cim-municipal-prices.js').validate('59350',f);
 assert.equal(v.features.length,12);assert.equal(v.features.filter(x=>x.properties.marches.Appartement['2026_S1'].mediane!==null).length,10);
 assert.equal(v.features.find(x=>x.properties.source_id==='9').properties.marches.Appartement['2026_S1'].mediane,4291.96);
 assert.equal(v.features.find(x=>x.properties.source_id==='3').properties.marches.Appartement['2026_S1'].mediane,null);
 for(const pe of ['2025','2026_S1'])assert.equal(v.features.reduce((n,x)=>n+x.properties.marches.Appartement[pe].n+x.properties.marches.Maison[pe].n,0),v.metadata.source_audit[pe].assigned);
 console.log('PASS Lille : fraîcheur, 12 territoires, 48 cellules, absence et conservation des effectifs');
}
