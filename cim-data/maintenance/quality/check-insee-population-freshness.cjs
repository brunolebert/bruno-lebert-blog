'use strict';
const crypto=require('node:crypto');
const catalog='https://www.insee.fr/fr/information/2008354';
const archive='https://www.insee.fr/fr/statistiques/fichier/9178186/ensemble.zip';
const installed={reference:2025,detailed:2023,sha256:'a2a5ab6c70ec2bcc70dc634465ee8da5636e34b39909e4baa2f96bb284ae90d0'};
function years(html){
 const match=(re)=>{const a=[...html.matchAll(re)].map(m=>Number(m[1]));return a.length?Math.max(...a):null;};
 return {reference:match(/>\s*Populations\s+(20\d{2})\s+de toutes les circonscriptions administratives\s*<\//gi),detailed:match(/>\s*Recensement\s+(20\d{2})\s*<\//gi)};
}
function compare(html,sha){
 const y=years(html);
 if(y.reference>installed.reference||y.detailed>installed.detailed||sha&&sha!==installed.sha256)return {status:'À QUALIFIER',detail:'Nouvelle édition ou archive de référence modifiée ; conserver le dernier jeu qualifié. Référence '+y.reference+' ; recensement détaillé '+y.detailed+'.'};
 if(y.reference!==installed.reference||y.detailed!==installed.detailed||!sha)return {status:'NON DÉTERMINÉ',detail:'Catalogue ou archive non confirmé ; aucune substitution.'};
 return {status:'AUCUN SIGNAL',detail:'Référence 2025 et RP détaillé 2023 confirmés ; SHA256 de l’archive de référence identique. Ce contrôle ne certifie pas les archives détaillées.'};
}
async function check(request){
 const response=await request(catalog);const html=await response.text();const result=compare(html,null);
 if(result.status==='À QUALIFIER'||years(html).reference!==installed.reference||years(html).detailed!==installed.detailed)return result;
 const r=await request(archive),reader=r.body.getReader(),hash=crypto.createHash('sha256');let n=0;
 for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>3000000){await reader.cancel();return {status:'À QUALIFIER',detail:'Archive de référence devenue plus volumineuse ; contrôle interrompu, conserver la précédente.'};}hash.update(value);}
 return compare(html,hash.digest('hex'));
}
module.exports={years,compare,check,installed};
