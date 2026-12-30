(function(global){
'use strict';
const base='https://data.geopf.fr/wfs';
const idPattern=/^[0-9A-Z]{5}_[A-Za-z0-9]{4,6}_[0-9]{5}(?:_[A-Za-z0-9]+)?$/;
const parcelPattern=/^[0-9A-Z]{14}$/;
const cache=new Map();let active=null;
const qualified=(value)=>String(value??'').trim();
function linksFrom(data,idu){
 if(!data||!Array.isArray(data.features)||!Number.isInteger(data.numberMatched)||data.numberMatched<0||data.numberReturned!==data.features.length)throw Error('Réponse IGN incomplète');
 const rows=new Map();
 for(const f of data.features){
  const p=f.properties||{};if(p.idu!==idu||!idPattern.test(p.id_adr)||p.id_adr.slice(0,5)!==idu.slice(0,5)||!['BAN','GEO'].includes(p.type_lien))continue;
  const old=rows.get(p.id_adr);if(!old||p.type_lien==='BAN')rows.set(p.id_adr,{id:p.id_adr,type:p.type_lien});
 }
 return {rows:[...rows.values()],total:data.numberMatched,truncated:data.numberMatched>data.features.length};
}
async function request(type,filter,fields,count,controller){
 const url=new URL(base);url.search=new URLSearchParams({SERVICE:'WFS',VERSION:'2.0.0',REQUEST:'GetFeature',TYPENAMES:type,OUTPUTFORMAT:'application/json',COUNT:String(count),CQL_FILTER:filter,PROPERTYNAME:fields});
 const timer=setTimeout(()=>controller.abort(),25000);
 try{const r=await fetch(url,{signal:controller.signal,credentials:'omit',cache:'default'});if(!r.ok)throw Error('IGN HTTP '+r.status);return await r.json();}finally{clearTimeout(timer);}
}
function stop(){if(active){active.abort();active=null;}}
async function lookup(code,idu){
 if(!parcelPattern.test(idu)||idu.slice(0,5)!==code)throw Error('Référence parcelle invalide');
 if(cache.has(idu))return cache.get(idu);
 stop();const controller=new AbortController();active=controller;
 try{
  const result=linksFrom(await request('BAN-PLUS:lien_adresse_parcelle',"idu='"+idu+"'",'id_adr,idu,type_lien,nb_adr,nb_parc',50,controller),idu);
  if(!result.rows.length){const out={...result,addresses:[]};cache.set(idu,out);while(cache.size>80)cache.delete(cache.keys().next().value);return out;}
  const wanted=result.rows.map(x=>x.id);
  const local=await global.CIMBanBundle?.labelsForIds(code,wanted).catch(()=>[])||[];
  const labels=new Map(local.filter(x=>wanted.includes(x.id)).map(x=>[x.id,x.label]));
  const missing=wanted.filter(id=>!labels.has(id));
  if(missing.length&&!controller.signal.aborted){
   try{const data=await request('BAN-PLUS:adresse',"id_adr IN ("+missing.map(id=>"'"+id+"'").join(',')+")",'id_adr,numero,rep,nom_voie,insee_com,nom_com',50,controller);
    if(!Array.isArray(data.features))throw Error('Adresse IGN invalide');
    for(const f of data.features){const p=f.properties||{};if(missing.includes(p.id_adr)&&p.insee_com===code&&Number.isInteger(p.numero)&&p.nom_voie&&p.nom_com){labels.set(p.id_adr,[p.numero,qualified(p.rep),p.nom_voie+',',p.nom_com].filter(Boolean).join(' '));}}
   }catch(e){if(controller.signal.aborted)throw e;}
  }
  if(controller.signal.aborted)throw Error('Sélection modifiée');
  const out={...result,addresses:result.rows.filter(x=>labels.has(x.id)).map(x=>({...x,label:labels.get(x.id)}))};
  cache.set(idu,out);while(cache.size>80)cache.delete(cache.keys().next().value);return out;
 }finally{if(active===controller)active=null;}
}
function mount(parent,code,idu,isCurrent){
 const details=document.createElement('details');details.style.cssText='margin:7px 0;color:#25445b';details.dataset.cimBanplus='1';
 const summary=document.createElement('summary');summary.textContent='Vérification complémentaire de l’adresse · IGN…';summary.style.cursor='pointer';details.append(summary);parent.append(details);
 lookup(code,idu).then(result=>{
  if(!isCurrent()||!details.isConnected)return;
  const n=result.addresses.length;
  summary.textContent=n?n+' adresse'+(n>1?'s':'')+' associée'+(n>1?'s':'')+' par l’IGN':'IGN : aucune adresse complémentaire identifiée';
  if(result.total&&!n)summary.textContent='IGN : liens trouvés, libellés non disponibles';
  const ul=document.createElement('ul');ul.style.cssText='margin:5px 0;padding-left:20px;font-size:13px';
  for(const a of result.addresses){const li=document.createElement('li');li.textContent=a.label+' · '+(a.type==='BAN'?'Lien déclaré BAN':'Rapprochement géométrique, à confirmer');ul.append(li);}
  if(n){details.append(ul);details.open=true;}
  const note=document.createElement('small');note.textContent=(result.truncated?'Liste partielle (50 liens maximum). ':'')+(result.rows.length>n?'Certains libellés n’ont pas pu être résolus. ':'')+'Source : BAN PLUS, IGN. Un lien géométrique ne prouve pas l’adresse du logement. Aucun rattachement individuel de DPE ou de fibre par approximation.';
  details.append(note);
 }).catch(()=>{if(!isCurrent()||!details.isConnected)return;summary.textContent='IGN : vérification momentanément indisponible';});
}
const api={linksFrom,lookup,mount,cancel:stop};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else global.CIMBanPlus=api;
})(typeof window!=='undefined'?window:globalThis);
