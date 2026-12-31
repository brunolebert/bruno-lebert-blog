'use strict';
function compareQpv(proof,dataset,headers){
 if(dataset.id!==proof.dataset_id||dataset.organization?.id!==proof.producer_id||dataset.license!==proof.license||!Array.isArray(dataset.resources))return {status:'À QUALIFIER',detail:'Producteur, licence ou schéma du catalogue QPV modifié.'};
 const r=dataset.resources.find(x=>x.id===proof.resource_id);
 if(!r||r.url!==proof.source_url||r.checksum?.type!=='sha1'||r.checksum.value!==proof.metadata_sha1||r.filesize!==proof.download_bytes)return {status:'À QUALIFIER',detail:'Ressource QPV modifiée, nouvelle qualification intégrale nécessaire.'};
 const newer=dataset.resources.filter(x=>x.id!==proof.resource_id&&/g[eé]ojson/i.test(x.title||'')&&/p[eé]rim[eè]tre/i.test(x.title||'')&&Date.parse(x.last_modified)>Date.parse('2026-01-16T14:46:55.779Z'));
 if(newer.length)return {status:'À QUALIFIER',detail:'Nouveau périmètre GeoJSON dans le catalogue ANCT : vérifier le millésime et les données.'};
 if(!headers)return {status:'NON DÉTERMINÉ',detail:'Archive QPV non contrôlée par HTTP.'};
 const size=headers.get('content-length'),etag=headers.get('etag'),modified=headers.get('last-modified');
 if(!size||!etag||!modified)return {status:'NON DÉTERMINÉ',detail:'Métadonnées HTTP QPV incomplètes ; ne pas conclure à une édition inchangée.'};
 if(Number(size)!==proof.download_bytes||etag!==proof.http_etag||modified!==proof.http_last_modified)return {status:'À QUALIFIER',detail:'Empreinte HTTP ou date de l’archive QPV différente ; télécharger et comparer avant toute mise à jour.'};
 return {status:'AUCUN SIGNAL',detail:'1 584 périmètres qualifiés indépendamment ; taille, ETag et date HTTP inchangés. SHA1 du catalogue historiquement différent du ZIP délivré, réserve documentée ; aucune substitution automatique.'};
}
module.exports={compareQpv};
