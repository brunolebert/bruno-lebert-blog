(()=>{
'use strict';
const SOURCES=[
 ['2026-01/06',2026,'4fa87df4-ac08-447f-8460-2daed16c2cfb'],
 ['2025',2025,'b3a0c6d2-2a5a-45a3-81a8-9e860caf5e14'],
 ['2024',2024,'e7421d40-c719-459c-a942-38d3a0a23fdf'],
 ['2023',2023,'c7cc1608-2e27-4754-8f59-54391ef363c6'],
 ['2022',2022,'8e32f824-9382-40b3-b0f5-3997aa4c4351'],
 ['2021-07/12',2021,'57ec266f-be5f-4daf-a9ce-b3af60391708']
];
const BASE='https://tabular-api.data.gouv.fr/api/resources/';
const COLUMNS='id_mutation,date_mutation,nature_mutation,valeur_fonciere,code_commune,id_parcelle,code_type_local,type_local,surface_reelle_bati,nombre_pieces_principales,adresse_numero,adresse_suffixe,adresse_code_voie,adresse_nom_voie,longitude,latitude';
const SALE=new Set(['Vente',"Vente en l'état futur d'achèvement",'Vente en l’état futur d’achèvement','Adjudication']);
const fnum=v=>v==null||v===''?null:Number(v);
const positive=v=>Number.isFinite(fnum(v))&&fnum(v)>0?fnum(v):null;
const idu=v=>/^(?:[0-9]{5}|2[AB][0-9]{3})[A-Z0-9]{9}$/.test(String(v||'').toUpperCase());
const unavailable=code=>/^(67|68|57|976)/.test(code);
const dateFr=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)?s.split('-').reverse().join('/'):s||'Date non renseignée';
const km=(a,b,c,d)=>{const r=Math.PI/180,x=(c-a)*r,y=(d-b)*r;return 12742000*Math.asin(Math.min(1,Math.sqrt(Math.sin(y/2)**2+Math.cos(b*r)*Math.cos(d*r)*Math.sin(x/2)**2)));};
const sig=r=>[r.id_parcelle,r.type_local,fnum(r.surface_reelle_bati),fnum(r.nombre_pieces_principales),r.adresse_numero,r.adresse_suffixe,r.adresse_code_voie].map(v=>String(v??'')).join('|');
function groupAct(rows){
 const groups=new Map();
 for(const r of rows){const key=String(r.id_mutation||'');if(!key)continue;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
 return groups;
}
function summarize(rows){
 const values=[...new Set(rows.map(r=>positive(r.valeur_fonciere)).filter(v=>v!==null))];
 return {date:rows[0]?.date_mutation||'',nature:rows[0]?.nature_mutation||'',value:values.length===1?values[0]:null,types:[...new Set(rows.map(r=>r.type_local).filter(Boolean))]};
}
// Les adresses de mutations ne sont jamais transformées en identité BAN ni en adresse actuelle certifiée.
function parcelAddresses(rows,id){
 if(!idu(id)||!Array.isArray(rows))return [];
 const out=new Map();
 for(const r of rows){if(String(r.id_parcelle)!==id||!SALE.has(r.nature_mutation)||!r.id_mutation||!/^\d{4}-\d{2}-\d{2}$/.test(String(r.date_mutation)))continue;
  const number=String(r.adresse_numero??'').trim(),suffix=String(r.adresse_suffixe??'').trim().toUpperCase(),street=String(r.adresse_nom_voie??'').trim().replace(/\s+/g,' ');
  if(!/^\d{1,4}$/.test(number)||Number(number)<=0||!street||street.length>140||!/[\p{L}]/u.test(street)||suffix&&!/^[A-Z]{1,5}$/.test(suffix))continue;
  const label=[number,suffix,street].filter(Boolean).join(' '),key=label.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  let e=out.get(key);if(!e){e={label,date:String(r.date_mutation),acts:new Set()};out.set(key,e);}e.acts.add(String(r.id_mutation));if(String(r.date_mutation)>e.date)e.date=String(r.date_mutation);
 }
 return [...out.values()].map(x=>({label:x.label,date:x.date,count:x.acts.size})).sort((a,b)=>b.date.localeCompare(a.date)||a.label.localeCompare(b.label));
}
function qualify(rows){
 if(!rows.length||rows.some(r=>!SALE.has(r.nature_mutation)))return null;
 const sum=summarize(rows);if(!sum.value)return null;
 const locals=new Map();
 for(const r of rows){if(![1,2,4].includes(Number(r.code_type_local)))continue;locals.set(sig(r),r);}
 if(locals.size!==1)return null;
 const r=[...locals.values()][0],surface=positive(r.surface_reelle_bati),type=String(r.type_local);
 if(!surface||!['Maison','Appartement'].includes(type))return null;
 const price=sum.value/surface;
 if(!(price>0&&price<=100000))return null;
 return {value:sum.value,date:sum.date,nature:sum.nature,price,type,surface,pieces:positive(r.nombre_pieces_principales),code:String(r.code_commune||''),parcelle:String(r.id_parcelle||''),numero:[r.adresse_numero,r.adresse_suffixe].filter(v=>v!=null&&v!=='').join(' '),voie:r.adresse_nom_voie||'',lon:fnum(r.longitude),lat:fnum(r.latitude),id:String(r.id_mutation||'')};
}
if(typeof module!=='undefined'&&module.exports){module.exports={summarize,qualify,groupAct,km,idu,sig,unavailable,parcelAddresses};return;}
async function query(source,filters,columns=COLUMNS,maxPages=6,signal){
 let rows=[],total=null;
 for(let page=1;page<=maxPages;page++){
  if(signal?.aborted)throw new DOMException('Aborted','AbortError');
  const controller=new AbortController(),cancel=()=>controller.abort();signal?.addEventListener('abort',cancel,{once:true});const timer=setTimeout(cancel,20000);
  try{
   const q=new URLSearchParams({...filters,columns,page:String(page),page_size:'100'});
   const r=await fetch(BASE+source[2]+'/data/?'+q,{credentials:'omit',signal:controller.signal});
   if(!r.ok)throw Error('DVF '+source[0]+' HTTP '+r.status);
   const j=await r.json();if(!Array.isArray(j.data)||!Number.isInteger(j.meta?.total)||j.meta.total<0)throw Error('Réponse DVF invalide');
   if(total!==null&&total!==j.meta.total)throw Error('DVF modifiées pendant la recherche');
   total=j.meta.total;rows.push(...j.data);
   if(rows.length>=total)return {rows,total,complete:rows.length===total};
   if(!j.data.length||!j.links?.next)throw Error('Pagination DVF incomplète');
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel)}
 }
 return {rows,total,complete:false};
}
async function pool(items,n,fn){const out=new Array(items.length);let i=0;await Promise.all(Array.from({length:Math.min(n,items.length)},async()=>{while(i<items.length){const k=i++;try{out[k]={ok:true,value:await fn(items[k])}}catch(e){out[k]={ok:false,error:String(e?.message||e)}}}}));return out;}
const histCache=new Map(),nearCache=new Map(),actCache=new Map();
function cachePut(cache,key,value,max=8){cache.set(key,value);while(cache.size>max)cache.delete(cache.keys().next().value);return value}
async function history(id,signal){
 if(!idu(id))throw Error('Référence parcellaire non confirmée');
 if(histCache.has(id))return histCache.get(id);
 const result=await pool(SOURCES,6,async source=>{
  const r=await query(source,{id_parcelle__exact:id},COLUMNS,10,signal);
  if(r.rows.some(x=>x.id_parcelle!==id))throw Error('Correspondance cadastrale incohérente');
  return {...r,source};
 });
 if(signal?.aborted)throw new DOMException('Aborted','AbortError');
 const acts=[],issues=[],addressRows=[];
 for(let i=0;i<result.length;i++){const p=result[i];if(!p.ok){issues.push(SOURCES[i][0]+' : indisponible');continue;}const r=p.value;if(!r.complete)issues.push(SOURCES[i][0]+' : résultat partiel');addressRows.push(...r.rows);for(const [mid,rows] of groupAct(r.rows)){const s=summarize(rows);if(SALE.has(s.nature))acts.push({...s,mid,source:r.source,addresses:parcelAddresses(rows,id)});}}
 acts.sort((a,b)=>b.date.localeCompare(a.date)||a.mid.localeCompare(b.mid));
 const output={acts,addresses:parcelAddresses(addressRows,id),complete:issues.length===0,issues};return output.complete?cachePut(histCache,id,output):output;
}
async function fullAct(source,mid,signal){
 const key=source[2]+'|'+mid;if(actCache.has(key))return actCache.get(key);
 const r=await query(source,{id_mutation__exact:mid},COLUMNS,10,signal);
 if(!r.complete||!r.rows.length||r.rows.some(x=>String(x.id_mutation)!==String(mid)))throw Error('Acte incomplet');
 return cachePut(actCache,key,{summary:summarize(r.rows),qualified:qualify(r.rows),parcels:new Set(r.rows.map(x=>x.id_parcelle).filter(Boolean)).size},30);
}
async function nearby(lon,lat,radius,years,signal,progress=()=>{}){
 if(!Number.isFinite(lon)||!Number.isFinite(lat)||![50,100,250,500,1000,2000].includes(radius))throw Error('Recherche géographique invalide');
 const key=[lon.toFixed(7),lat.toFixed(7),radius,years||'all'].join('|');if(nearCache.has(key))return nearCache.get(key);
 const cutoff=years===1?'2025-07-01':years===3?'2023-07-01':'2021-07-01';const sources=SOURCES.filter(s=>s[1]>=Number(cutoff.slice(0,4)));
 const y=radius/110900,x=radius/(111320*Math.max(.2,Math.cos(lat*Math.PI/180)));
 const filters={longitude__greater:(lon-x).toFixed(7),longitude__less:(lon+x).toFixed(7),latitude__greater:(lat-y).toFixed(7),latitude__less:(lat+y).toFixed(7),code_type_local__in:'1,2'};
 progress("Recherche dans "+sources.length+" millésimes DVF…");const p=await pool(sources,3,async source=>({...await query(source,filters,'id_mutation,longitude,latitude,id_parcelle,type_local,date_mutation',4,signal),source}));
 if(signal?.aborted)throw new DOMException('Aborted','AbortError');
 let issues=[],raw=0,candidates=[];
 for(let i=0;i<p.length;i++){
  const item=p[i];if(!item.ok){issues.push(sources[i][0]+' : indisponible');continue;}
  const r=item.value;raw+=r.total;if(!r.complete)issues.push(r.source[0]+' : périmètre trop dense, résultat partiel');
  const unique=new Map();
  for(const a of r.rows){if(String(a.date_mutation)<cutoff)continue;const al=fnum(a.longitude),at=fnum(a.latitude);if(al===null||at===null||!Number.isFinite(al)||!Number.isFinite(at)||!a.id_mutation)continue;const d=km(lon,lat,al,at);if(d<=radius&&(!unique.has(a.id_mutation)||unique.get(a.id_mutation)>d))unique.set(a.id_mutation,d);}
  for(const [id,d] of unique)candidates.push({id,d,source:r.source});
 }
 candidates.sort((a,b)=>a.d-b.d);if(candidates.length>300){issues.push('Plus de 300 actes candidats ; réduire le rayon ou la période');candidates=candidates.slice(0,300);}
 const batches=[];for(const source of sources){const ids=candidates.filter(c=>c.source[2]===source[2]).map(c=>c.id);for(let i=0;i<ids.length;i+=40)batches.push({source,ids:ids.slice(i,i+40)});}
 let done=0;progress("Qualification de "+candidates.length+" actes candidats…");const full=await pool(batches,3,async ({source,ids})=>{try{return {source,ids,...await query(source,{id_mutation__in:ids.join(',')},COLUMNS,6,signal)}}finally{done++;progress("Vérification des actes : "+done+"/"+batches.length+" lots")}});
 if(signal?.aborted)throw new DOMException('Aborted','AbortError');
 const matches=[];
 for(let i=0;i<full.length;i++){
  const item=full[i];if(!item.ok){issues.push('Vérification d’actes indisponible');continue;}
  const r=item.value;if(!r.complete){issues.push('Vérification partielle d’actes');continue;}
  const groups=groupAct(r.rows);if(r.rows.some(a=>!r.ids.includes(String(a.id_mutation)))||r.ids.some(id=>!groups.has(id))){issues.push('Réponse de qualification incohérente');continue;}
  for(const a of groups.values()){const q=qualify(a);if(!q||q.date<cutoff||!Number.isFinite(q.lon)||!Number.isFinite(q.lat))continue;q.d=km(lon,lat,q.lon,q.lat);if(q.d<=radius)matches.push(q);}
 }
 matches.sort((a,b)=>a.d-b.d||b.date.localeCompare(a.date));const result={matches,complete:issues.length===0,issues:[...new Set(issues)],raw,candidates:candidates.length};return result.complete?cachePut(nearCache,key,result):result;
}
const el=(tag,txt)=>{const a=document.createElement(tag);if(txt)a.textContent=txt;return a};
const euro=v=>Math.round(v).toLocaleString('fr-FR')+' €';
function button(t){const b=el('button',t);b.type='button';b.style.cssText='display:block;width:100%;min-height:44px;background:#1468ab;color:white;border:0;border-radius:8px;font-weight:700;margin:7px 0;cursor:pointer';return b}
let addressController=null;const recentAddressCache=new Map();
function cancelAddressEvidence(){addressController?.abort();addressController=null;}
async function recentAddresses(id,signal){
 if(!idu(id))throw Error('Parcelle invalide');if(histCache.has(id)){const r=histCache.get(id);return {addresses:r.addresses,scope:'2021–2026',complete:r.complete};}if(recentAddressCache.has(id))return recentAddressCache.get(id);
 const columns='id_mutation,date_mutation,nature_mutation,id_parcelle,adresse_numero,adresse_suffixe,adresse_nom_voie';let rows=[],complete=true;const examined=[];
 for(const src of SOURCES.slice(0,2)){try{const r=await query(src,{id_parcelle__exact:id},columns,3,signal);if(r.rows.some(x=>x.id_parcelle!==id))throw Error('Parcelle incohérente');rows.push(...r.rows);complete=complete&&r.complete;examined.push(src[0]);if(parcelAddresses(rows,id).length)break;}catch(e){if(signal?.aborted)throw e;complete=false;}}
 const result={addresses:parcelAddresses(rows,id),scope:examined.join(' et ')||'périodes récentes',complete};return complete?cachePut(recentAddressCache,id,result,50):result;
}
function mountAddressEvidence(parent,parcel,current){
 cancelAddressEvidence();const box=el('section');box.dataset.cimDvfAdresse='';box.style.cssText='padding:8px 0;color:#25445b';box.setAttribute('aria-live','polite');parent.append(box);const id=String(parcel?.idu||'');if(!idu(id)||unavailable(id.slice(0,5)))return null;
 const controller=new AbortController();addressController=controller;let historyLoaded=false,lastTitle=null;
 const render=(r,full=false)=>{if(!current()||!box.isConnected||historyLoaded&&!full)return;if(full){historyLoaded=true;controller.abort();}box.replaceChildren();const x=r.addresses||[];box.dataset.state=x.length?'ready':'empty';if(!x.length){box.append(el('small',r.complete?'Aucune adresse numérotée trouvée dans les actes '+r.scope+'.':'Adresses DVF temporairement indisponibles ou résultat partiel.'));return;}
  const title=document.getElementById('detailTitle'),sub=document.getElementById('detailSubtitle');if(title&&(['Parcelle sélectionnée','Adresse à confirmer'].includes(title.textContent)||lastTitle&&title.textContent===lastTitle&&sub?.textContent==='Adresse historique DVF · à confirmer')){lastTitle=x.length===1?x[0].label:x.length+' adresses relevées dans les ventes';title.textContent=lastTitle;if(sub)sub.textContent='Adresse historique DVF · à confirmer';}box.append(el('strong',x.length===1?'Adresse relevée dans les ventes (DVF)':'Adresses relevées dans les ventes (DVF)'));const list=el('ul');list.style.cssText='padding-left:18px;margin:6px 0';for(const a of x){list.append(el('li',a.label+' · dernier acte '+dateFr(a.date)));}box.append(list,el('small','Adresse historique sur la parcelle exacte · '+r.scope+(r.complete?'':' (résultat partiel)')+'. À confirmer : ni adresse BAN actuelle ni identification d’un logement.'));
 };
 box.dataset.state='loading';box.append(el('small','Recherche d’une adresse dans les ventes récentes…'));recentAddresses(id,controller.signal).then(r=>render(r)).catch(()=>{if(!controller.signal.aborted&&current()&&box.isConnected){box.dataset.state='error';box.replaceChildren(el('small','Vérification DVF indisponible. Consultez les ventes de la parcelle.'));}}).finally(()=>{if(addressController===controller)addressController=null;});
 return result=>render({addresses:result.addresses,scope:'juillet 2021–juin 2026',complete:result.complete},true);
}
function mount(parent,{code,address,parcel,addressEvidence}){
 const section=el('section');section.id='cimDvfActes';section.style.cssText='margin:10px 0;padding:10px;border:1px solid #d5e0eb;border-radius:9px';
 section.append(el('strong','Ventes signées'));
 if(unavailable(code)){section.append(el('p','DVF non diffusées dans ce territoire.'));parent.append(section);return;}
 const ids=parcel?[parcel.idu]:String(address?.parcelles||'').split('|').filter(idu);const keys=[...new Set(ids.filter(idu))];
 if(keys.length===1){
  const b=button('Voir les ventes de cette parcelle'),status=el('p');status.setAttribute('role','status');const list=el('div');section.append(b,status,list);
  let controller=null;
  b.onclick=async()=>{controller?.abort();controller=new AbortController();list.replaceChildren();b.disabled=true;status.textContent='Recherche dans les six fichiers DVF officiels…';try{const result=await history(keys[0],controller.signal);if(!section.isConnected)return;addressEvidence?.(result);status.textContent=(result.complete?'':'Résultat partiel · ')+result.acts.length+' acte(s) de vente trouvé(s) entre juillet 2021 et juin 2026'+(result.issues.length?' ; périodes manquantes : '+result.issues.join(', '):'')+'.';if(!result.acts.length)list.append(el('p',result.complete?'Aucune vente recensée pour cette parcelle.':'Aucune vente trouvée dans les périodes accessibles.'));let index=0;
   const show=()=>{list.replaceChildren();if(!result.acts.length)return;const act=result.acts[index],n=el('div');n.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:6px';const back=button('‹'),next=button('›');for(const btn of [back,next])btn.style.cssText='min-height:44px;width:44px;background:#edf5fb;color:#144d82;border:1px solid #b1c6dc;border-radius:8px';back.setAttribute('aria-label','Acte précédent');next.setAttribute('aria-label','Acte suivant');back.disabled=index===0;next.disabled=index===result.acts.length-1;back.onclick=()=>{index--;show()};next.onclick=()=>{index++;show()};n.append(back,el('strong','Acte '+(index+1)+' sur '+result.acts.length),next);if(result.acts.length>1)list.append(n);const card=el('div');card.style.cssText='background:#edf5fb;padding:9px;border-radius:8px;margin:6px 0';card.append(el('p',dateFr(act.date)+' · '+act.nature),el('strong',act.value===null?'Valeur non établie':euro(act.value)+' · valeur globale de l’acte'),el('p',act.types.length?act.types.join(', '):'Nature des locaux non renseignée'));if(act.addresses?.length)card.append(el('p','Adresse(s) de l’acte : '+act.addresses.map(a=>a.label).join(' ; ')+' · à confirmer'));const verify=button('Vérifier le contenu de l’acte');const detail=el('p');verify.onclick=async()=>{verify.disabled=true;detail.textContent='Vérification en cours…';try{const a=await fullAct(act.source,act.mid,controller.signal);if(!card.isConnected)return;const q=a.qualified;detail.textContent=q?q.type+' · '+q.surface+' m²'+(q.pieces?' · '+q.pieces+' pièce(s)':'')+' · '+euro(q.price)+'/m² (valeur globale / surface bâtie)'+(a.parcels>1?' · acte comportant plusieurs parcelles':''):'Acte non monolocal ou surface/prix non qualifiés : aucun prix au m² attribuable.';}catch{detail.textContent='Détail temporairement indisponible, aucun prix au m² calculé.';}finally{verify.disabled=false;}};card.append(verify,detail);list.append(card);};show();
  }catch{if(section.isConnected)status.textContent='DVF temporairement indisponibles. Réessayez.';}finally{b.disabled=false;}};
 }else section.append(el('p',keys.length>1?'Plusieurs parcelles possibles : cliquez sur celle souhaitée pour consulter ses ventes.':'Référence cadastrale non confirmée : cliquez sur la parcelle souhaitée.'));
 if(address&&!parcel||parcel&&Number.isFinite(parcel.longitude)&&Number.isFinite(parcel.latitude)){const b=button(parcel?'Comparer les ventes autour de cette parcelle':'Charger les comparables DVF autour de cette adresse');b.onclick=()=>window.CIMNearbyLive?.activate();section.append(b);}
 const note=el('small','Source : DGFiP / data.gouv.fr · livraison octobre 2026. Actes associés à la parcelle, pas nécessairement au même logement. Données consultées à la demande.');section.append(note);parent.append(section);
}
window.CIMDvfLive={history,nearby,fullAct,mount,unavailable,mountAddressEvidence,cancelAddressEvidence};
for(const evt of ['cim:reset-selection','cim:address-selected','cim:territory-selected'])window.addEventListener(evt,cancelAddressEvidence);
})();

