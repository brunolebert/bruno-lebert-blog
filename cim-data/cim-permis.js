/* Autorisations d'urbanisme SDES / Sitadel. Consultation à la demande, sans stockage ni données du demandeur. */
(()=>{
'use strict';
const base='https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1/datafiles/';
const source='https://www.data.gouv.fr/datasets/liste-des-permis-de-construire-et-autres-autorisations-durbanisme';
const catalogue={
 logements:{rid:'8b35affb-55fc-4c1f-915b-7750f974446a',label:'Création de logements (PC / DP)',id:'NUM_DAU',state:'ETAT_DAU',extra:['TYPE_DAU','I_EXTENSION','I_SURELEVATION','NB_LGT_TOT_CREES','SURF_HAB_CREEE']},
 locaux:{rid:'f8f0700f-806c-40a7-83b1-f21cf507e7c4',label:'Locaux non résidentiels (PC / DP)',id:'NUM_DAU',state:'ETAT_DAU',extra:['TYPE_DAU','I_EXTENSION','I_SURELEVATION','SURF_LOC_CREEE']},
 amenager:{rid:'96883f50-538b-41f9-a059-c6eb97e6a23a',label:'Permis d’aménager',id:'NUM_PA',state:'ETAT_PA',extra:['SUPERFICIE_TERRAIN']},
 demolir:{rid:'1a9a2f0c-56fe-4e69-84a7-fbbda2121f02',label:'Permis de démolir',id:'NUM_PD',state:'ETAT_PD',extra:['SUPERFICIE_TERRAIN']}
};
const codes={2:'Autorisé',4:'Annulé',5:'Commencé',6:'Terminé'};
const validCode=c=>typeof c==='string'&&/^(?:[0-9]{5}|2[AB][0-9]{3})$/.test(c);
function scope(c){
 if(!validCode(c))return null;
 const n=Number(c.slice(-2));
 if(/^132(?:0[1-9]|1[0-6])$/.test(c))return {comm:'13055',postal:String(13000+n),label:'Marseille · code postal '+String(13000+n)};
 if(/^751(?:0[1-9]|1[0-9]|20)$/.test(c))return {comm:'75056',postal:String(75000+n),label:'Paris · code postal '+String(75000+n)};
 if(/^6938[1-9]$/.test(c))return {comm:'69123',postal:String(69000+Number(c.slice(-1))),label:'Lyon · code postal '+String(69000+Number(c.slice(-1)))};
 return {comm:c,postal:null,label:'Commune du lieu des travaux'};
}
function meta(raw,k){
 const d=catalogue[k];if(!d||raw?.rid!==d.rid||!/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(raw.millesime)||raw?.dataset?.license!=='fr-lo'||!Array.isArray(raw.columns)||!/^\d{4}-\d{2}-\d{2}$/.test(raw.temporal_coverage?.end||''))throw Error('Édition Sitadel non reconnue');
 const cols=new Set(raw.columns.map(c=>c.name));
 const needed=['COMM',d.id,d.state,'DATE_REELLE_AUTORISATION','AN_DEPOT','ADR_CODPOST_TER'];
 if(needed.some(c=>!cols.has(c)))throw Error('Schéma Sitadel incomplet');
 const pairs=Array.from({length:25},(_,i)=>['SEC_CADASTRE'+(i+1),'NUM_CADASTRE'+(i+1)]);
 return {parcelFields:pairs.every(pair=>pair.every(c=>cols.has(c)))?pairs.flat():null,edition:raw.millesime,end:raw.temporal_coverage.end,diffusion:String(raw.date_diffusion||'').slice(0,10),fields:[...needed,'DATE_REELLE_DOC','DATE_REELLE_DAACT','ADR_NUM_TER','ADR_LIBVOIE_TER','ADR_LIEUDIT_TER','ADR_LOCALITE_TER',...d.extra].filter(c=>cols.has(c))};
}
function url(k,m,c,period,page){
 const d=catalogue[k],s=scope(c);
 if(!d||!s||![2,5,14].includes(period)||!Number.isInteger(page)||page<1||page>10000||!m?.fields?.length)throw Error('Recherche invalide');
 const start=Math.max(2013,Number(m.end.slice(0,4))-(period-1));
 const q=new URLSearchParams({millesime:m.edition,COMM:'eq:'+s.comm,AN_DEPOT:'gte:'+start,pageSize:'20',page:String(page),columns:m.fields.join(',')});
 if(s.postal)q.set('ADR_CODPOST_TER','eq:'+s.postal);
 return {href:base+d.rid+'/rows?'+q,start,scope:s};
}
const safeText=x=>typeof x==='string'?x.trim().slice(0,160):typeof x==='number'&&Number.isFinite(x)?String(x):'';
const finite=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0?x:null;
function validatePage(raw,k,m,c,page,pageSize=20){
 const d=catalogue[k],s=scope(c);
 if(!d||!s||!Number.isSafeInteger(raw?.total)||raw.total<0||Number(raw.page)!==page||Number(raw.pageSize)!==pageSize||!Array.isArray(raw.data)||raw.data.length>pageSize||raw.data.length>raw.total)throw Error('Page Sitadel non conforme');
 const results=[],seen=new Set();let held=0;for(const r of raw.data){
  if(r.COMM!==s.comm||s.postal&&r.ADR_CODPOST_TER!==s.postal)throw Error('Résultat en dehors du périmètre');
  const id=safeText(r[d.id]),state=codes[r[d.state]]||'État non renseigné';
  const signature=JSON.stringify(m.fields.map(k=>r[k]??null));if(!/^[A-Z0-9]{8,20}$/i.test(id)||seen.has(signature)){held++;continue;}seen.add(signature);
  const dateValue=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')?v:null;const date=dateValue(r.DATE_REELLE_AUTORISATION);
  const address=[safeText(r.ADR_NUM_TER),safeText(r.ADR_LIBVOIE_TER)||safeText(r.ADR_LIEUDIT_TER),safeText(r.ADR_CODPOST_TER),safeText(r.ADR_LOCALITE_TER)].filter(Boolean).join(' ');
  results.push({id,state,date,startDate:dateValue(r.DATE_REELLE_DOC),endDate:dateValue(r.DATE_REELLE_DAACT),address,type:({PC:'Permis de construire',DP:'Déclaration préalable',PA:'Permis d’aménager',PD:'Permis de démolir'})[r.TYPE_DAU]||({amenager:'Permis d’aménager',demolir:'Permis de démolir'})[k]||'Autorisation d’urbanisme',extension:r.I_EXTENSION===true,surelevation:r.I_SURELEVATION===true,units:finite(r.NB_LGT_TOT_CREES),surface:finite(k==='logements'?r.SURF_HAB_CREEE:k==='locaux'?r.SURF_LOC_CREEE:r.SUPERFICIE_TERRAIN)});
 }
 return {total:raw.total,page,results,held,last:Math.max(1,Math.ceil(raw.total/pageSize))};
}

// Sitadel lists up to 25 section/number pairs, without the cadastral prefix.
// A non-zero prefix or a mismatch between commune and IDU is therefore not qualified.
const parcelPageSize=100, parcelLimit=10;
function parcelScope(code,idu){
 const match=/^([0-9]{5}|2[AB][0-9]{3})([0-9]{3})([A-Z0-9]{2})([0-9]{4})$/.exec(idu||'');
 const s=scope(code);if(!match||!s||match[1]!==code||match[2]!=='000'||!/^0?[A-Z]{1,2}$/.test(match[3])||Number(match[4])===0)return null;
 return {...s,section:match[3].replace(/^0/,''),numero:String(Number(match[4]))};
}
function parcelUrl(k,m,code,idu,page){
 const d=catalogue[k],s=parcelScope(code,idu);if(!d||!s||!Array.isArray(m?.parcelFields)||m.parcelFields.length!==50||!Number.isInteger(page)||page<1||page>parcelLimit)throw Error('Périmètre cadastral ou schéma Sitadel non qualifiable');
 const fields=[...new Set([...m.fields,...m.parcelFields])];
 const q=new URLSearchParams({millesime:m.edition,COMM:'eq:'+s.comm,pageSize:String(parcelPageSize),page:String(page),columns:fields.join(',')});
 if(s.postal)q.set('ADR_CODPOST_TER','eq:'+s.postal);
 // No AN_DEPOT filter: a decision from 2013 can concern a deposit before 2013.
 return {href:base+d.rid+'/rows?'+q,scope:s,fields};
}
function parcelPage(raw,k,m,code,idu,page){
 const q=parcelUrl(k,m,code,idu,page),s=q.scope;
 // A short or inconsistent page is never described as a complete negative result.
 if(!Number.isSafeInteger(raw?.total)||raw.total<0||Number(raw.page)!==page||Number(raw.pageSize)!==parcelPageSize||!Array.isArray(raw.data)||raw.data.length!==Math.min(parcelPageSize,Math.max(0,raw.total-(page-1)*parcelPageSize)))throw Error('Pagination Sitadel incomplète');
 const matches=[];let missing=0;for(const row of raw.data){
  if(row.COMM!==s.comm||s.postal&&row.ADR_CODPOST_TER!==s.postal)throw Error('Périmètre Sitadel incohérent');
  if(m.parcelFields.some(f=>!Object.prototype.hasOwnProperty.call(row,f)))throw Error('Références cadastrales incomplètes');
  let found=false,hasRef=false;for(let i=1;i<=25;i++){
   const sec=safeText(row['SEC_CADASTRE'+i]).toUpperCase().replace(/^0(?=[A-Z]$)/,''),num=safeText(row['NUM_CADASTRE'+i]);
   if(/^[A-Z]{1,2}$/.test(sec)&&/^\d{1,4}$/.test(num)&&Number(num)>0){hasRef=true;if(sec===s.section&&String(Number(num))===s.numero)found=true;}
  }if(!hasRef)missing++;if(found)matches.push(row);
 }
 const r=validatePage({...raw,data:matches},k,{...m,fields:q.fields},code,page,parcelPageSize);
 return {...r,scanned:raw.data.length,missing,matches:matches.length,limited:r.last>parcelLimit};
}

if(typeof module!=='undefined'&&module.exports){module.exports={catalogue,source,scope,meta,url,validatePage,parcelScope,parcelUrl,parcelPage,parcelLimit,parcelPageSize};return;}
const el=(tag,txt)=>{const a=document.createElement(tag);if(txt!==undefined)a.textContent=txt;return a;};
const nf=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:0});
const metadata=new Map();
async function request(href,signal){const controller=new AbortController();const abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});const timer=setTimeout(abort,25000);try{const r=await fetch(href,{signal:controller.signal,credentials:'omit',cache:'no-store'});if(!r.ok)throw Error('SDES HTTP '+r.status);const text=await r.text();if(text.length>2000000)throw Error('Réponse trop volumineuse');return JSON.parse(text);}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}}
async function edition(k,signal){const cached=metadata.get(k);if(cached&&Date.now()-cached.at<3600000)return cached.m;const m=meta(await request(base+catalogue[k].rid,signal),k);metadata.set(k,{m,at:Date.now()});return m;}
function button(t){const b=el('button',t);b.type='button';b.style.cssText='min-height:40px;padding:7px 10px;border:1px solid #bdd0e3;border-radius:8px;background:#edf5fb;color:#174e83;font-weight:650;cursor:pointer';return b;}
function mount(parent,code,current=()=>true){
 if(!parent||!scope(code))return;const detail=el('details');detail.dataset.cimPermis='';detail.style.cssText='border-top:1px solid #d5e0eb;margin:12px 0;padding-top:10px;color:#294968';const title=el('summary','Permis et autorisations d’urbanisme (Sitadel)');title.style.cssText='font-size:14px;font-weight:700;cursor:pointer;padding:7px 0;min-height:32px';
 const controls=el('div');controls.style.cssText='display:grid;gap:6px;margin:6px 0';const kind=el('select');kind.setAttribute('aria-label','Type d’autorisation');for(const [k,d] of Object.entries(catalogue)){const op=el('option',d.label);op.value=k;kind.append(op);}const period=el('select');period.setAttribute('aria-label','Période des dépôts');for(const [n,t] of [[2,'Deux années civiles les plus récentes'],[5,'Cinq années civiles'],[14,'Les quatorze dernières années (depuis 2013 au plus tôt)']]){const op=el('option',t);op.value=n;period.append(op);}for(const n of [kind,period])n.style.cssText='width:100%;min-height:40px;padding:7px;border:1px solid #bdd0e3;border-radius:7px;background:white;color:#294968';controls.append(kind,period);
 const result=el('div');result.setAttribute('aria-live','polite');detail.append(title,controls,result);parent.append(detail);
 let active=null,loaded=false,serial=0;
 function safe(){return detail.open&&detail.isConnected&&current();}
 async function render(page=1){
  const n=++serial;active?.abort();active=new AbortController();const signal=active.signal;loaded=false;kind.disabled=true;period.disabled=true;detail.dataset.state='loading';result.replaceChildren(el('p','Recherche dans la publication officielle SDES…'));
  const k=kind.value;
  try{
   const m=await edition(k,signal);if(n!==serial||!safe())return;const q=url(k,m,code,Number(period.value),page);const r=validatePage(await request(q.href,signal),k,m,code,page);if(n!==serial||!safe())return;
   result.replaceChildren(el('strong',q.scope.label+' · dépôts depuis '+q.start),el('p',nf.format(r.total)+' enregistrement(s) publié(s) dans cette sélection · données jusqu’au '+m.end.split('-').reverse().join('/')+'.'));
   if(q.scope.postal)result.append(el('small','Filtre du code postal du terrain, distinct du découpage de l’arrondissement ; les codes manquants ne sont pas inclus.'));
   if(!r.results.length)result.append(el('p','Aucun résultat dans cette sélection. Cela ne prouve pas l’absence de permis ou de travaux.'));
   for(const a of r.results){
    const box=el('details');box.style.cssText='border:1px solid #d5e0eb;background:#f8fafc;padding:8px;border-radius:8px;margin:6px 0';const text=a.type+' · '+a.state+(a.date?' · autorisation '+a.date.split('-').reverse().join('/'):'');box.append(el('summary',text));const id=el('p','Référence publique : '+a.id);box.append(id);if(a.startDate)box.append(el('p','Début de chantier déclaré : '+a.startDate.split('-').reverse().join('/')));if(a.endDate)box.append(el('p','Achèvement déclaré : '+a.endDate.split('-').reverse().join('/')));
    if(a.address)box.append(el('p','Lieu des travaux déclaré : '+a.address));if(a.units!==null)box.append(el('p','Logements créés déclarés : '+nf.format(a.units)));if(a.surface!==null)box.append(el('p',(k==='logements'?'Surface habitable créée':k==='locaux'?'Surface de locaux créée':'Superficie déclarée du terrain')+' : '+nf.format(a.surface)+' m²'));if(a.extension||a.surelevation)box.append(el('p',[a.extension?'Extension':null,a.surelevation?'Surélévation':null].filter(Boolean).join(' · ')+' déclarée'));result.append(box);
   }
   if(r.held)result.append(el('small',r.held+' référence(s) non exploitables sur cette page, non présentées.'));
   const nav=el('div');nav.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px;margin:8px 0';const prev=button('‹ Précédent'),next=button('Suivant ›');prev.disabled=page<=1;next.disabled=page>=r.last;prev.onclick=()=>render(page-1);next.onclick=()=>render(page+1);nav.append(prev,el('small','Page '+page+' / '+r.last),next);if(r.last>1)result.append(nav);
   result.append(el('p','Autorisations publiées du territoire, pas nécessairement de cette parcelle. Les déclarations créant des logements et certains travaux seulement sont couvertes, pas toutes les extensions. Statut déclaré, actualisation mensuelle avec délais de remontée. Vérifier en mairie avant un projet.'));
   const a=el('a','Source : SDES – Sitadel · '+m.edition+' · Licence Ouverte');a.href=source;a.target='_blank';a.rel='noopener noreferrer';a.style.cssText='display:block;color:#1263ad';result.append(a);detail.dataset.state='ready';loaded=true;kind.disabled=false;period.disabled=false;
  }catch(e){if(n!==serial||!safe())return;result.replaceChildren(el('p','Service Sitadel temporairement indisponible. Réessayez ou consultez la source officielle.'));const retry=button('Réessayer');retry.onclick=()=>render(page);result.append(retry);detail.dataset.state='error';kind.disabled=false;period.disabled=false;}
 }
 detail.addEventListener('toggle',()=>{if(detail.open&&!loaded)render();else if(!detail.open){++serial;active?.abort();kind.disabled=false;period.disabled=false;}});
 for(const c of [kind,period])c.addEventListener('change',()=>{if(detail.open)render(1);else loaded=false;});
}

function mountParcel(parent,code,parcel,current=()=>true){
 if(!parent||!parcel?.idu)return;
 const detail=el('details');detail.dataset.cimPermisParcelle='';detail.style.cssText='border-top:1px solid #d5e0eb;margin:12px 0;padding-top:10px;color:#294968';
 const title=el('summary','Permis de cette parcelle (Sitadel)');title.style.cssText='font-size:14px;font-weight:700;cursor:pointer;padding:7px 0;min-height:32px';
 const body=el('div');body.setAttribute('aria-live','polite');detail.append(title,body);parent.append(detail);
 const s=parcelScope(code,parcel.idu);if(!s){body.append(el('p','Référence cadastrale non qualifiable dans Sitadel : consultez les autorisations communales et les archives de la mairie.'));return;}
 body.append(el('p','Recherche des références de section et de numéro déclarées, dans la publication disponible depuis 2013. Les références anciennes, modifiées ou non renseignées et certains travaux peuvent manquer.'));
 if(s.postal)body.append(el('small','Périmètre municipal filtré par code postal du terrain : les codes postaux manquants ne sont pas inclus.'));
 const select=el('select');select.setAttribute('aria-label','Type de permis sur la parcelle');select.style.cssText='width:100%;min-height:40px';for(const [k,d] of Object.entries(catalogue)){const op=el('option',d.label);op.value=k;select.append(op);}
 const start=button('Rechercher les références déclarées');const result=el('div');result.setAttribute('role','status');body.append(select,start,result);
 let active=null,serial=0;const still=()=>detail.open&&detail.isConnected&&current();
 start.onclick=async()=>{
  const n=++serial;active?.abort();active=new AbortController();const signal=active.signal;const k=select.value;
  start.disabled=select.disabled=true;detail.dataset.state='loading';result.replaceChildren(el('p','Recherche des références…'));
  try{
   const m=await edition(k,signal);if(n!==serial||!still())return;let rows=[],scanned=0,missing=0,held=0,total=null,pages=1;
   for(let page=1;page<=Math.min(pages,parcelLimit);page++){
    const q=parcelUrl(k,m,code,parcel.idu,page);const r=parcelPage(await request(q.href,signal),k,m,code,parcel.idu,page);if(n!==serial||!still())return;
    if(total!==null&&total!==r.total)throw Error('Publication modifiée durant la lecture');total=r.total;pages=r.last;scanned+=r.scanned;missing+=r.missing;held+=r.held;rows.push(...r.results);
    result.replaceChildren(el('p',nf.format(scanned)+' / '+nf.format(total)+' enregistrements examinés…'));
   }
   if(n!==serial||!still())return;
   const complete=scanned===total;const dedup=new Map();for(const r of rows){const key=JSON.stringify(r);if(!dedup.has(key))dedup.set(key,r);}
   result.replaceChildren(el('strong',dedup.size+' référence(s) correspondante(s) · '+catalogue[k].label),el('p',nf.format(scanned)+' / '+nf.format(total)+' enregistrements examinés · édition '+m.edition+' · jusqu’au '+m.end.split('-').reverse().join('/')+'.'));
   if(!complete)result.append(el('p','Recherche partielle : limite de '+nf.format(parcelLimit*parcelPageSize)+' enregistrements atteinte. Ce résultat ne permet pas de conclure à l’absence de permis.'));
   if(missing||held)result.append(el('small',missing+' enregistrement(s) sans référence cadastrale exploitable, '+held+' correspondance(s) non affichée(s).'));
   if(!dedup.size)result.append(el('p',complete?'Aucun enregistrement correspondant dans cette catégorie et ce périmètre publiés. Cela ne prouve pas l’absence d’autorisation ou de travaux.':'Aucune correspondance dans la partie examinée.'));
   for(const a of dedup.values()){
    const box=el('details');box.style.cssText='border:1px solid #d5e0eb;padding:8px;margin:6px 0;border-radius:8px';box.append(el('summary',a.type+' · '+a.state+(a.date?' · '+a.date.split('-').reverse().join('/'):'') ));box.append(el('p','Référence publique : '+a.id));if(a.address)box.append(el('p','Lieu des travaux déclaré : '+a.address));if(a.units!==null)box.append(el('p','Logements créés déclarés : '+nf.format(a.units)));if(a.surface!==null)box.append(el('p',(k==='logements'?'Surface habitable créée':k==='locaux'?'Surface de locaux créée':'Superficie déclarée du terrain')+' : '+nf.format(a.surface)+' m²'));if(a.extension||a.surelevation)box.append(el('p',[a.extension?'Extension':null,a.surelevation?'Surélévation':null].filter(Boolean).join(' · ')+' déclarée'));result.append(box);
   }
   result.append(el('p','Les autorisations d’une autre catégorie ne sont pas encore recherchées. Pour le dossier original et les constructions anciennes, consultez la mairie.'));
   const a=el('a','Source officielle SDES – Sitadel');a.href=source;a.target='_blank';a.rel='noopener noreferrer';result.append(a);detail.dataset.state=complete?'ready':'partial';
  }catch(e){if(n!==serial||!still())return;detail.dataset.state='error';result.replaceChildren(el('p',/HTTP 429/.test(e.message)?'Source temporairement limitée : recherche interrompue, aucun résultat négatif ne peut être déduit. Réessayez plus tard.':'Recherche non terminée : données indisponibles ou périmètre non vérifiable. Aucun résultat négatif ne peut être déduit.'));}
  finally{if(n===serial){start.disabled=select.disabled=false;}}
 };
 select.onchange=()=>{++serial;active?.abort();start.disabled=select.disabled=false;detail.dataset.state='idle';result.replaceChildren();};
 detail.addEventListener('toggle',()=>{if(!detail.open){++serial;active?.abort();start.disabled=select.disabled=false;if(detail.dataset.state==='loading'){detail.dataset.state='idle';result.replaceChildren();}}});
}

window.CIMPermis={mount,mountParcel};
})();
