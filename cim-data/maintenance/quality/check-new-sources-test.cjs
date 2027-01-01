'use strict';
const assert=require('node:assert/strict'),f=require('./check-new-sources.cjs');
function check(){
 const shape=(ref,title)=>({id:ref.id,title,filesize:ref.bytes,checksum:{type:'sha1',value:ref.sha}});
 const expect=(v,status)=>assert.equal(v.status,status,v.detail);
 const i={edition:'2026_T3'},j={license:'fr-lo',resources:[shape(f.IPE,'2026T3-Immeuble'),shape(f.IPE.reference,'reference-operateurs-infrastructure-ftth')]};
 expect(f.ipe(i,j),'AUCUN SIGNAL');expect(f.ipe(i,{...j,resources:[...j.resources,{title:'2026T4-Immeuble'}]}),'À QUALIFIER');expect(f.ipe(i,{...j,license:'x'}),'À QUALIFIER');expect(f.ipe(i,{...j,resources:[{...j.resources[0],filesize:1},j.resources[1]]}),'À QUALIFIER');
 const q={license:'lov2',resources:[{title:'Indicateurs de qualité FttH par réseau (11/2022 - 03/2026)',filesize:475430,url:'https://static.data.gouv.fr/resources/test.csv'}]},qi={periode:'2025-10/2026-03'};
 expect(f.fibreQuality(qi,q),'VÉRIFIER');expect(f.fibreQuality(qi,{...q,resources:[{...q.resources[0],title:'Indicateurs de qualité FttH par réseau (11/2022 - 09/2026)'}]}),'À QUALIFIER');expect(f.fibreQuality(qi,{...q,resources:[{...q.resources[0],filesize:2000000}]}),'À QUALIFIER');
 const r={license:'lov2',resources:f.RIGHTS_IDS.map(id=>({id,title:'Fichier des parcelles (situation 2026).zip'}))};expect(f.rights({edition:'2026-01-01'},r),'AUCUN SIGNAL');expect(f.rights({edition:'2026-01-01'},{...r,resources:[...r.resources,{title:'Fichier des parcelles (situation 2027).zip'}]}),'À QUALIFIER');
 const n={license:'lov2',resources:[shape(f.NOISE[13],'CBS2022 Département 013.zip'),shape(f.NOISE[84],'CBS2022 Département 084.zip')]};expect(f.noise({year:2022,departements:['13','84']},n),'AUCUN SIGNAL');expect(f.noise({year:2022,departements:['13','84']},{...n,resources:[...n.resources,{title:'CBS2027 Département 013.zip'}]}),'À QUALIFIER');
 const m={license:'fr-lo',resources:[{id:'8c572168-c926-4221-879f-6873abdce11d'}]};expect(f.mobile({edition:2026},m,'<a href="2026/index.html">2026</a>'),'VÉRIFIER');expect(f.mobile({edition:2026},m,'<a href="2027/index.html">2027</a>'),'À QUALIFIER');
 const h={};for(const [k,v] of Object.entries(f.MOBILE))h[k]=new Headers({'content-length':String(v.bytes),etag:v.etag});expect(f.mobileHeaders(h),'AUCUN SIGNAL');h.data.set('etag','x');expect(f.mobileHeaders(h),'À QUALIFIER');h.data.set('etag',f.MOBILE.data.etag);delete h.voix;expect(f.mobileHeaders(h),'NON DÉTERMINÉ');
 const ni={collected:'2026-12-31',processed:'2026-12-30T23:00:30.110000+00:00',total:72},nj={license:'lov2'},ods={dataset_id:'244400404_logements-abordables-nantes-metropole',metas:{default:{license:'Licence Ouverte-LO',publisher:'Nantes Métropole',data_processed:ni.processed,records_count:72}}};expect(f.nantes(ni,nj,ods,new Date('2027-01-01')),'AUCUN SIGNAL');expect(f.nantes(ni,nj,ods,new Date('2027-01-08')),'À QUALIFIER');expect(f.nantes(ni,{license:'x'},ods,new Date('2027-01-01')),'À QUALIFIER');
 const ci={edition:'2026_T3',sources:Object.fromEntries(['OF','BOUY','FREE','SFR0'].map(op=>[op,{bytes:123,etag:'"t"'}]))},cj={license:'fr-lo',resources:[{id:'10d96761-e8d7-4b9b-87f1-b827f7659c01'}]};expect(f.coverageModel(ci,cj,'<a href="2026_T3/index.html">T3</a>'),'VÉRIFIER');expect(f.coverageModel(ci,cj,'<a href="2026_T4/index.html">T4</a>'),'À QUALIFIER');const ch=Object.fromEntries(Object.keys(ci.sources).map(op=>[op,new Headers({'content-length':'123',etag:'"t"'})]));expect(f.coverageHeaders(ci,ch),'AUCUN SIGNAL');ch.OF.set('etag','x');expect(f.coverageHeaders(ci,ch),'À QUALIFIER');
 console.log('PASS contrôles des sept nouvelles sources : versions, licences, empreintes, seuils et expiration.');
}
if(require.main===module)check();
module.exports=check;

