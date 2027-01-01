'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const IPE={id:'d08589fd-00fa-4510-829f-a4159655a0d1',sha:'f69a98fd463d6849f2dbab9fca9887dc073d7ed8',bytes:849650913,reference:{id:'4949fef1-db7e-4061-be26-9ce1277c9981',sha:'fcbd1b8a0292134644a876ac5263e4c05a45db8a',bytes:27648}};
const RIGHTS_IDS=['899f7720-5a05-499d-bd72-728fc3a41354','e9448c92-7f7b-4ca5-a23f-e4e55a8c8eb0','42ee89bc-5ffc-46f4-ab93-6696a3fb071c'];
const NOISE={13:{id:'fbc62c62-3e77-4f6f-99fc-4ce45bc97ad7',sha:'8b497da1b9dc4064083019c3802a71d82b661a1c',bytes:17271306},84:{id:'69840b72-a878-4f8a-9931-e2bfdb49b1d7',sha:'9d6cb07902bf30d59cac59fa70c9e2abe4b10eb5',bytes:7047260}};
const MOBILE={data:{file:'2026_QoS_Metropole_data_habitations.csv',bytes:99741328,etag:'"823d62654f4dc4fa06eecf67f4442126"'},voix:{file:'2026_QoS_Metropole_voix_habitations.csv',bytes:69916915,etag:'"5a9fc2093ee888c44f37b896212a726e"'}};
const result=(status,detail)=>({status,detail});
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const resource=(j,id)=>j.resources.find(x=>x.id===id);
const same=(r,ref)=>r&&r.filesize===ref.bytes&&r.checksum?.type==='sha1'&&r.checksum?.value===ref.sha;
function ipe(index,j){
 if(j.license!=='fr-lo')return result('À QUALIFIER','Licence du catalogue IPE modifiée.');
 const all=j.resources.map(r=>String(r.title).match(/^(20\d{2})\s*T([1-4])\s*-\s*Immeuble$/i)).filter(Boolean);
 const latest=all.length?Math.max(...all.map(m=>Number(m[1])*10+Number(m[2]))):0;
 const installed=String(index.edition).match(/^(20\d{2})_T([1-4])$/);if(!latest||!installed)return result('NON DÉTERMINÉ','Millésime IPE non reconnu.');
 const q=Number(installed[1])*10+Number(installed[2]);if(latest>q)return result('À QUALIFIER','Nouvelle édition IPE '+Math.floor(latest/10)+' T'+latest%10+' ; conserver le jeu qualifié.');
 if(index.edition!=='2026_T3')return result('NON DÉTERMINÉ','Édition '+index.edition+' ; actualiser la référence d’intégrité.');
 if(!same(resource(j,IPE.id),IPE)||!same(resource(j,IPE.reference.id),IPE.reference))return result('À QUALIFIER','Ressource immeubles ou référentiel opérateurs modifié.');
 return result('AUCUN SIGNAL','IPE 2026 T3 et référentiel opérateurs : tailles et SHA1 du catalogue exacts.');
}
function fibreQuality(index,j){
 if(j.license!=='lov2')return result('À QUALIFIER','Licence des indicateurs de fiabilité modifiée.');
 const r=j.resources.filter(x=>/^Indicateurs de qualité FttH par réseau/i.test(x.title||''));
 if(r.length!==1)return result('À QUALIFIER','Ressource par réseau non univoque, vérifier le catalogue.');
 const m=String(r[0].title).match(/(\d{2})\/(20\d{2})\s*\)\s*$/),installed=String(index.periode).split('/').at(-1);if(!m||!/^20\d{2}-\d{2}$/.test(installed))return result('NON DÉTERMINÉ','Période de qualité non reconnue.');
 const period=m[2]+'-'+m[1];if(period!==installed)return result('À QUALIFIER','Période source '+period+' différente de '+installed+'.');
 if(!Number.isInteger(r[0].filesize)||r[0].filesize<1||r[0].filesize>1000000||!/^https:\/\/static\.data\.gouv\.fr\/resources\//.test(r[0].url))return result('À QUALIFIER','Taille ou origine de la ressource modifiée.');
 return {status:'VÉRIFIER',resource:r[0],period};
}
function rights(index,j){
 if(j.license!=='lov2')return result('À QUALIFIER','Licence DGFiP modifiée.');
 const archives=j.resources.filter(r=>/parcelles/i.test(r.title||'')&&/\.zip$/i.test(r.title||''));
 const years=archives.map(r=>String(r.title).match(/situation\s*(20\d{2})/i)?.[1]).filter(Boolean).map(Number);
 const latest=years.length?Math.max(...years):null;const current=Number(String(index.edition).slice(0,4));if(!latest||!current)return result('NON DÉTERMINÉ','Millésime DGFiP non reconnu.');
 if(latest>current)return result('À QUALIFIER','Nouvelle situation cadastrale '+latest+' ; requalification et rapprochements nécessaires.');
 if(current!==2026)return result('NON DÉTERMINÉ','Actualiser les références des archives de parcelles '+current+'.');
 if(!RIGHTS_IDS.every(id=>resource(j,id)))return result('À QUALIFIER','Archive de parcelles DGFiP supprimée ou remplacée.');
 return result('AUCUN SIGNAL','Dernière situation DGFiP 2026, trois archives officielles présentes. Contrôle du catalogue uniquement, pas du contenu des archives volumineuses.');
}
function noise(index,j){
 if(j.license!=='lov2')return result('À QUALIFIER','Licence Cerema modifiée.');
 if(index.year!==2022||index.departements.some(d=>!NOISE[d]))return result('NON DÉTERMINÉ','Actualiser la référence de couverture et d’empreintes des contours.');
 for(const d of index.departements){
  const key=String(d).padStart(3,'0'),ref=NOISE[d];if(!same(resource(j,ref.id),ref))return result('À QUALIFIER','Ressource Cerema '+d+' remplacée.');
  const latest=j.resources.map(r=>String(r.title).match(/^CBS(20\d{2})\s+Département\s+(\d{3})\.zip$/i)).filter(m=>m&&m[2]===key).map(m=>Number(m[1]));if(latest.some(y=>y>index.year))return result('À QUALIFIER','Nouvelle édition Cerema département '+d+'.');
 }
 return result('AUCUN SIGNAL','Cerema 2022, fichiers des départements intégrés : taille et SHA1 catalogue exacts.');
}
function mobile(index,j,html){
 if(j.license!=='fr-lo'||!resource(j,'8c572168-c926-4221-879f-6873abdce11d'))return result('À QUALIFIER','Catalogue ou licence ARCEP mobile modifiés.');
 const years=[...html.matchAll(/href=["'](20\d{2})\/index\.html["']/g)].map(m=>Number(m[1]));if(!years.length)return result('NON DÉTERMINÉ','Millésime mobile non reconnu.');
 if(Math.max(...years)>index.edition)return result('À QUALIFIER','Nouvelle campagne mobile '+Math.max(...years)+'.');
 if(index.edition!==2026)return result('NON DÉTERMINÉ','Actualiser les références de taille/ETag de la campagne '+index.edition+'.');
 return {status:'VÉRIFIER'};
}
function mobileHeaders(headers){
 for(const [k,ref] of Object.entries(MOBILE)){
  const h=headers[k];if(!h||!h.get('content-length')||!h.get('etag'))return result('NON DÉTERMINÉ','Métadonnées de la ressource '+k+' incomplètes.');
  if(Number(h.get('content-length'))!==ref.bytes||h.get('etag')!==ref.etag)return result('À QUALIFIER','Ressource mobile '+k+' modifiée depuis la campagne qualifiée.');
 }
 return result('AUCUN SIGNAL','Campagne 2026 habitation : tailles et ETag identiques ; aucun téléchargement massif.');
}
function nantes(index,j,ods,now=new Date()){
 const m=ods?.metas?.default;if(j.license!=='lov2'||ods?.dataset_id!=='244400404_logements-abordables-nantes-metropole'||m?.license!=='Licence Ouverte-LO'||m.publisher!=='Nantes Métropole')return result('À QUALIFIER','Identité, licence ou périmètre du catalogue Nantes modifié.');
 if(m.data_processed!==index.processed||m.records_count!==index.total)return result('À QUALIFIER','Catalogue Nantes actualisé depuis le secours qualifié ; préparer un nouveau secours.');
 const age=(now-Date.parse(index.collected))/86400000;if(!Number.isFinite(age)||age<0)return result('NON DÉTERMINÉ','Date du secours Nantes invalide.');
 if(age>=7)return result('À QUALIFIER','Secours Nantes âgé de '+Math.floor(age)+' jours ; préparer son renouvellement avant limite 14 jours.');
 return result('AUCUN SIGNAL','Catalogue Nantes : traitement et nombre de fiches identiques ; secours '+Math.floor(age)+' jour(s).');
}

function coverageModel(index,j,html){
 if(j.license!=='fr-lo'||!resource(j,'10d96761-e8d7-4b9b-87f1-b827f7659c01'))return result('À QUALIFIER','Catalogue ou licence ARCEP couverture théorique modifiés.');
 const q=[...html.matchAll(/href=["'](20\d{2})_T([1-4])\/index\.html["']/g)].map(m=>Number(m[1])*10+Number(m[2]));const v=String(index.edition).match(/^(20\d{2})_T([1-4])$/);if(!q.length||!v)return result('NON DÉTERMINÉ','Trimestre couverture 4G non reconnu.');if(Math.max(...q)>Number(v[1])*10+Number(v[2]))return result('À QUALIFIER','Nouvelle publication couverture théorique ARCEP ; requalification du maillage nécessaire.');return {status:'VÉRIFIER'};
}
function coverageHeaders(index,headers){for(const op of ['OF','BOUY','FREE','SFR0']){const h=headers[op],m=index.sources?.[op];if(!h||!m||!h.get('content-length')||!h.get('etag'))return result('NON DÉTERMINÉ','Métadonnées couverture 4G '+op+' incomplètes.');if(Number(h.get('content-length'))!==m.bytes||h.get('etag')!==m.etag)return result('À QUALIFIER','Ressource couverture théorique '+op+' modifiée.');}return result('AUCUN SIGNAL','Couverture 4G : tailles et ETag des quatre fichiers de référence identiques ; pas de téléchargement massif.');}

function schoolNational(idx,cat,ods,ann){
 const m=ods?.metas?.default;if(cat.license!=='lov2'||ann.license!=='lov2'||ods?.dataset_id!=='fr-en-carte-scolaire-colleges-publics'||m?.license!=='Licence Ouverte v2.0 (Etalab)'||m.publisher!=="Direction générale de l'Enseignement scolaire")return result('À QUALIFIER','Identité ou licence de la carte scolaire ou de l’annuaire modifiée.');
 if(m.modified!==idx.source_modified||m.data_processed!==idx.source_processed||m.records_count!==idx.count_source_rows)return result('À QUALIFIER','Carte scolaire nationale actualisée ; requalifier les règles de rue et secteurs.');
 const r=ann.resources.filter(x=>x.title==='etablissements_scolaires_1er_et_2nd_degre.csv');if(r.length!==1||r[0].filesize!==idx.directory_bytes||r[0].checksum?.type!=='sha1'||r[0].checksum.value!==idx.directory_sha1)return result('À QUALIFIER','Annuaire des établissements modifié ; actualiser les correspondances UAI.');
 return result('AUCUN SIGNAL','Carte scolaire : traitement et nombre de lignes identiques. Annuaire : taille et SHA1 catalogue exacts.');
}
function schoolLocal(meta){const m=meta?.metas?.default;if(meta?.dataset_id!=='sectorisation-colleges-classes-6eme'||m?.publisher!=='Conseil départemental de la Haute-Garonne'||m.license!=='Licence Ouverte v2.0 (Etalab)')return result('À QUALIFIER','Identité ou licence de la source Haute-Garonne modifiée.');if(!m.data_processed)return result('NON DÉTERMINÉ','Date locale non renseignée.');return result('SOURCE DIRECTE','Haute-Garonne 6e, source interrogée au point de sélection ; mise à jour '+m.data_processed+'.');}
function checks({root,read,request,dataset,inspect,add}){
 const jobs=[];const has=p=>fs.existsSync(path.join(root,p));const push=(name,fn)=>jobs.push(inspect(name,async()=>{const r=await fn();add(name,r.status,r.detail);}));
 if(has('fibre-quality/oi-index.json'))push('ARCEP exploitant IPE',async()=>ipe(read('fibre-quality/oi-index.json'),await dataset('le-marche-du-haut-et-tres-haut-debit-fixe-deploiements')));
 if(has('fibre-quality/quality.json'))push('ARCEP fiabilité fibre',async()=>{const idx=read('fibre-quality/quality.json'),v=fibreQuality(idx,await dataset('qualite-des-reseaux-en-fibre-optique'));if(v.status!=='VÉRIFIER')return v;const r=await request(v.resource.url);const n=Number(r.headers.get('content-length')||0);if(n>1000000)return result('À QUALIFIER','Ressource de qualité trop volumineuse.');const reader=r.body.getReader(),bs=[];let total=0;for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>1000000){await reader.cancel();return result('À QUALIFIER','Ressource de qualité trop volumineuse.');}bs.push(Buffer.from(value));}return sha(Buffer.concat(bs))===idx.sha256?result('AUCUN SIGNAL','Période '+v.period+' : SHA256 source exact.'):result('À QUALIFIER','Indicateurs de qualité par réseau modifiés.');});
 if(has('propriete-morale/index.json'))push('DGFiP droits personnes morales',async()=>rights(read('propriete-morale/index.json'),await dataset('fichiers-des-locaux-et-des-parcelles-des-personnes-morales')));
 if(has('bruit-transport/index.json'))push('Cerema bruit stratégique',async()=>noise(read('bruit-transport/index.json'),await dataset('cartes-de-bruit-strategiques-des-reseaux-routiers-et-ferroviaires-non-concedes-directive-europeenne-2002-49-ce')));
 if(has('mobile-qualite/index.json'))push('ARCEP mesures mobiles',async()=>{const [j,html]=await Promise.all([dataset('mon-reseau-mobile'),request('https://data.arcep.fr/mobile/mesures_qualite_arcep/').then(r=>r.text())]);const v=mobile(read('mobile-qualite/index.json'),j,html);if(v.status!=='VÉRIFIER')return v;const h={};await Promise.all(Object.entries(MOBILE).map(async([k,m])=>{h[k]=(await request('https://data.arcep.fr/mobile/mesures_qualite_arcep/2026/Metropole/'+m.file,'HEAD')).headers;}));return mobileHeaders(h);});
 if(has('programmes/nantes-accession-secours.json'))push('Nantes accession abordable',async()=>{const idx=read('programmes/nantes-accession-secours.json');const [j,ods]=await Promise.all([dataset('68779b781e93340c3534b313'),request('https://data.nantesmetropole.fr/api/explore/v2.1/catalog/datasets/244400404_logements-abordables-nantes-metropole').then(r=>r.json())]);return nantes(idx,j,ods);});
 if(has('mobile-couverture/index.json'))push('ARCEP couverture 4G théorique',async()=>{const idx=read('mobile-couverture/index.json'),[j,html]=await Promise.all([dataset('mon-reseau-mobile'),request('https://data.arcep.fr/mobile/couvertures_theoriques/').then(r=>r.text())]);const v=coverageModel(idx,j,html);if(v.status!=='VÉRIFIER')return v;if(!/^20\d{2}_T[1-4]$/.test(idx.edition))return result('NON DÉTERMINÉ','Trimestre non reconnu.');const h={};await Promise.all(['OF','BOUY','FREE','SFR0'].map(async op=>{h[op]=(await request('https://data.arcep.fr/mobile/couvertures_theoriques/'+idx.edition+'/Metropole/00_Metropole/'+idx.edition+'_couv_Metropole_'+op+'_4G_data.gpkg.7z','HEAD')).headers;}));return coverageHeaders(idx,h);});
 if(has('carte-scolaire/index.json')){push('Carte scolaire nationale et annuaire',async()=>{const idx=read('carte-scolaire/index.json');const [cat,ods,ann]=await Promise.all([dataset('60e678fececb26f4352c4f6a'),request('https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/fr-en-carte-scolaire-colleges-publics').then(r=>r.json()),dataset('6ad71e950088f37b63ef3c20')]);return schoolNational(idx,cat,ods,ann);});push('Carte scolaire Haute-Garonne',async()=>schoolLocal(await request('https://data.haute-garonne.fr/api/explore/v2.1/catalog/datasets/sectorisation-colleges-classes-6eme').then(r=>r.json())));}
 return jobs;
}
module.exports={schoolNational,schoolLocal,coverageModel,coverageHeaders,ipe,fibreQuality,rights,noise,mobile,mobileHeaders,nantes,checks,IPE,RIGHTS_IDS,NOISE,MOBILE};


