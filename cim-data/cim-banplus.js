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
 try{const r=await fetch(url,{signal:controller.signal,credentials:'omit',cache:'default',referrerPolicy:'no-referrer'});if(!r.ok)throw Error('IGN HTTP '+r.status);const n=Number(r.headers.get('content-length'));if(n>1000000)throw Error('Réponse IGN trop volumineuse');const text=await r.text();if(text.length>1000000)throw Error('Réponse IGN trop volumineuse');return JSON.parse(text);}finally{clearTimeout(timer);}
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
function primaryAddress(result){
 if(!result||!Array.isArray(result.addresses)||!result.addresses.length||result.truncated||result.total!==result.addresses.length||result.rows?.length!==result.addresses.length)return null;
 const n=result.addresses.length;if(!result.addresses.every(a=>a&&typeof a.label==='string'&&a.label.trim()&&['BAN','GEO'].includes(a.type)))return null;
 const allDeclared=result.addresses.every(a=>a.type==='BAN');
 return {title:n===1?result.addresses[0].label:n+' adresses associées par l’IGN',source:allDeclared?'Lien déclaré BAN PLUS':'Rapprochement IGN à confirmer',label:allDeclared?'Adresse(s) associée(s)':'Adresse(s) possible(s)',value:result.addresses.map(a=>a.label).join(' ; ')};
}
function mount(parent,code,idu,isCurrent,onResolved){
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
  if(typeof onResolved==='function')onResolved(primaryAddress(result));
 }).catch(()=>{if(!isCurrent()||!details.isConnected)return;summary.textContent='IGN : vérification momentanément indisponible';if(typeof onResolved==='function')onResolved({unavailable:true});});
}
// Address-to-parcel verification is explicit and never promoted from a geometric match to a declaration.
const addressCache=new Map();let addressActive=null;
const normal=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[-’']/g,' ').replace(/\s+/g,' ').trim();
const normalNumber=s=>normal(s).replace(/\s/g,'');
function addressLinksFrom(data,id,code){
 if(!idPattern.test(id)||id.slice(0,5)!==code||!data||!Array.isArray(data.features)||!Number.isInteger(data.numberMatched)||data.numberMatched<0||data.numberReturned!==data.features.length||data.numberMatched<data.features.length||data.features.length>20)throw Error('Réponse IGN incomplète');
 const rows=new Map();for(const f of data.features){const p=f?.properties;if(!p||p.id_adr!==id||!parcelPattern.test(String(p.idu||''))||p.idu.slice(0,5)!==code||!['BAN','GEO'].includes(p.type_lien))continue;const prev=rows.get(p.idu);if(!prev||p.type_lien==='BAN')rows.set(p.idu,{idu:p.idu,type:p.type_lien});}
 return {rows:[...rows.values()],total:data.numberMatched,truncated:data.numberMatched>data.features.length};
}
function legacyId(address,results){
 const c=String(address?.code||''),num=normalNumber(address?.numero),street=normal(address?.voie),lat=Number(address?.latitude),lon=Number(address?.longitude);
 if(!/^[0-9A-Z]{5}$/.test(c)||!num||!street||!Number.isFinite(lat)||!Number.isFinite(lon)||!Array.isArray(results))return null;
 const ids=new Set();for(const x of results){if(x?.type!=='housenumber'||x.code!==c||!idPattern.test(String(x.id||''))||x.id.slice(0,5)!==c||normalNumber(x.number)!==num||normal(x.street)!==street||(address.postcode&&x.postcode!==address.postcode)||!Number.isFinite(x.lon)||!Number.isFinite(x.lat))continue;const distance=Math.hypot((x.lon-lon)*111320*Math.cos(lat*Math.PI/180),(x.lat-lat)*111320);if(distance<=2)ids.add(x.id);}
 return ids.size===1?[...ids][0]:null;
}
function stopAddress(){if(addressActive){addressActive.abort();addressActive=null;}}
async function lookupAddress(address){
 const code=String(address?.code||'');if(!/^[0-9A-Z]{5}$/.test(code)||!address?.label)throw Error('Adresse invalide');let id=String(address.banId||'');if(!idPattern.test(id)||id.slice(0,5)!==code)id='';
 stopAddress();const controller=new AbortController();addressActive=controller;const clock=setTimeout(()=>controller.abort(),25000);
 try{
  if(!id){if(!global.CIMBanLive?.search)return {status:'no_exact_address',rows:[]};const candidates=await global.CIMBanLive.search(address.label,controller.signal);id=legacyId(address,candidates);if(!id)return {status:'no_exact_address',rows:[]};}
  if(controller.signal.aborted)throw Error('Sélection modifiée');
  if(addressCache.has(id))return addressCache.get(id);
  const result=addressLinksFrom(await request('BAN-PLUS:lien_adresse_parcelle',"id_adr='"+id+"'",'id_adr,idu,type_lien,nb_adr,nb_parc',20,controller),id,code);
  if(controller.signal.aborted)throw Error('Sélection modifiée');const out={...result,status:'ok'};addressCache.set(id,out);while(addressCache.size>80)addressCache.delete(addressCache.keys().next().value);return out;
 }finally{clearTimeout(clock);if(addressActive===controller)addressActive=null;}
}
function mountAddress(parent,address,isCurrent){
 stopAddress();const box=document.createElement('section');box.dataset.cimBanplusAddress='1';box.style.cssText='margin:10px 0;color:#25445b';const button=document.createElement('button');button.type='button';button.textContent='Vérifier la parcelle avec l’IGN';button.style.cssText='min-height:40px;padding:8px 10px;border:1px solid #7693b1;border-radius:8px;background:#fff;color:#174e83;font:700 13px/1.3 system-ui;cursor:pointer';box.append(button);
 const result=document.createElement('div');result.setAttribute('role','status');result.setAttribute('aria-live','polite');result.style.cssText='margin-top:7px';box.append(result);parent.append(box);
 const message=t=>{result.replaceChildren(document.createTextNode(t));};
 button.addEventListener('click',async()=>{if(!isCurrent()||!box.isConnected||button.disabled)return;button.disabled=true;message('Vérification IGN en cours…');try{
  const q=await lookupAddress(address);if(!isCurrent()||!box.isConnected)return;
  if(q.status==='no_exact_address'){message('Aucune adresse IGN actuelle ne correspond exactement à cette référence historique. Aucune parcelle n’a été attribuée.');return;}
  if(!q.rows.length){message(q.total?'L’IGN renvoie des liens non qualifiables pour cette adresse.':'Aucune parcelle associée retrouvée par l’IGN.');return;}
  result.replaceChildren();const intro=document.createElement('p');intro.textContent=q.rows.length+' parcelle'+(q.rows.length>1?'s':'')+' associée'+(q.rows.length>1?'s':'')+' par l’IGN'+(q.truncated?' (liste partielle)':'')+'.';result.append(intro);
  const ul=document.createElement('ul');ul.style.cssText='padding-left:17px;margin:6px 0';
  for(const [i,row] of q.rows.entries()){const li=document.createElement('li');li.style.margin='6px 0';const type=document.createElement('span');type.textContent='Parcelle '+(i+1)+' · '+(row.type==='BAN'?'Lien déclaré BAN':'Rapprochement géométrique, à confirmer');li.append(type);const mapButton=document.createElement('button');mapButton.type='button';mapButton.textContent='Voir sur la carte';mapButton.style.cssText='display:block;min-height:40px;margin:5px 0;padding:5px 8px;border:1px solid #7693b1;border-radius:6px;background:#fff;color:#174e83;cursor:pointer';li.append(mapButton);
   mapButton.addEventListener('click',()=>{if(!isCurrent()||!box.isConnected)return;const cad=global.CIMCadastreMarseille;const hit=cad?.visible?.().filter(p=>p.idu===row.idu&&String(p.code)===String(address.code))||[];if(hit.length!==1){let note=li.querySelector('[data-map-note]');if(!note){note=document.createElement('p');note.dataset.mapNote='1';li.append(note);}note.textContent='La parcelle n’est pas encore visible à ce cadrage. Affichez les parcelles ou zoomez davantage.';return;}cad.highlight(hit[0]);global.dispatchEvent(new CustomEvent('cim:parcel-requested',{detail:hit[0]}));});
   const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Référence cadastrale';details.append(summary,document.createTextNode(row.idu));li.append(details);ul.append(li);}
  result.append(ul);const note=document.createElement('small');note.textContent='Source : BAN PLUS, IGN. Un rapprochement géométrique ne prouve pas l’adresse d’un logement.';result.append(note);
 }catch(e){if(isCurrent()&&box.isConnected)message('Vérification IGN momentanément indisponible. Réessayez si nécessaire.');}finally{if(isCurrent()&&box.isConnected)button.disabled=false;}});
 return box;
}

const api={linksFrom,primaryAddress,lookup,mount,cancel:stop,addressLinksFrom,legacyId,lookupAddress,mountAddress,cancelAddress:stopAddress};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else {global.CIMBanPlus=api;global.addEventListener('cim:territory-selected',stopAddress);global.addEventListener('cim:parcel-requested',stopAddress);}
})(typeof window!=='undefined'?window:globalThis);
