(()=>{
'use strict';
const codeOK=c=>typeof c==='string'&&/^(?:[0-9]{5}|2[AB][0-9]{3})$/.test(c);
const clean=(v,max)=>typeof v==='string'&&v.trim()&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v)?v.trim():null;
const idOK=(id,code)=>codeOK(code)&&typeof id==='string'&&id.startsWith(code)&&/^[A-Z0-9]{14}$/.test(id);
const banOK=(id,code)=>codeOK(code)&&typeof id==='string'&&id.length<=64&&id.startsWith(code+'_')&&/^(?:[0-9]{5}|2[AB][0-9]{3})_[A-Za-z0-9]{4,6}_[0-9]{5}(?:_[A-Za-z0-9]+)?$/.test(id);
// Only exact, certified identifier changes may replay a historic shared address.
function resolveBan(id,code,streetIds,aliases){
 if(!banOK(id,code)||!Array.isArray(streetIds)||streetIds.includes(id))return id;
 if(!aliases||typeof aliases!=="object"||Array.isArray(aliases)||!Object.prototype.hasOwnProperty.call(aliases,id))return id;
 const target=aliases[id];
 return target!==id&&banOK(target,code)&&streetIds.filter(x=>x===target).length===1?target:id;
}
function coordinate(v){if(v===null||typeof v==='boolean'||v===''||typeof v==='undefined'||typeof v==='string'&&!/^[-+]?\d+(?:\.\d+)?$/.test(v))return null;const n=Number(v);return Number.isFinite(n)?n:null;}
function coords(lat,lon){const y=coordinate(lat),x=coordinate(lon);return y!==null&&x!==null&&Math.abs(y)<85&&Math.abs(x)<=180?{lat:y,lon:x}:null;}
function build(selection,base){
 const url=new URL('/cim-data/explorateur.html',base);if(!['http:','https:'].includes(url.protocol))throw Error('Adresse web non valide');const p=url.searchParams,k=selection?.kind,c=String(selection?.code||'');
 if(k==='home')return url.href;
 if(k==='territory'&&codeOK(c)){p.set('territoire',c);const q=clean(selection.quartier,180);if(q)p.set('quartier',q);return url.href;}
 if(k==='address'){
  const a=selection.address||{},label=clean(a.label,180),slug=clean(a.slug,155),n=clean(a.numero,15),ban=banOK(a.banId,c)?a.banId:null,parcel=idOK(a.parcelles,c)?a.parcelles:null,xy=coords(a.latitude,a.longitude);
  if(!a.liveBan&&codeOK(c)&&slug&&n&&(ban||parcel||xy)){p.set('code',c);p.set('voie',slug);p.set('numero',n);if(ban)p.set('ban',ban);if(parcel)p.set('parcelle',parcel);if(!ban&&xy){p.set('lat',xy.lat.toFixed(7));p.set('lon',xy.lon.toFixed(7));}return url.href;}
  if(label){p.set('adresse',label);return url.href;}
 }
 if(k==='parcel'&&codeOK(c)){const a=selection.parcel||{},xy=coords(a.latitude,a.longitude);if(idOK(a.idu,c)&&xy){p.set('territoire',c);p.set('parcelle',a.idu);p.set('lat',xy.lat.toFixed(7));p.set('lon',xy.lon.toFixed(7));return url.href;}}
 return null;
}
function parseParcel(params,code,bbox){const id=params.get('parcelle'),xy=coords(params.get('lat'),params.get('lon'));if(!idOK(id,code)||!xy||!Array.isArray(bbox)||bbox.length!==4||!bbox.every(Number.isFinite)||bbox[0]>bbox[2]||bbox[1]>bbox[3]||xy.lon<bbox[0]-.002||xy.lon>bbox[2]+.002||xy.lat<bbox[1]-.002||xy.lat>bbox[3]+.002)return null;return {idu:id,...xy};}
if(typeof module!=='undefined'&&module.exports){module.exports={build,parseParcel,banOK,idOK,coords,resolveBan};return;}
const el=(tag,text)=>{const a=document.createElement(tag);if(text!=null)a.textContent=text;return a;};
function mount(parent,selection,isCurrent=()=>true){let url;try{url=build(selection,location.href);}catch{return;}if(!url||!parent)return;const wrap=el('div');wrap.dataset.cimShare='';wrap.style.cssText='margin:10px 0 6px';const button=el('button',selection.kind==='address'?'Partager cette adresse':selection.kind==='parcel'?'Partager cette parcelle':selection.kind==='home'?'Partager CIM Data':'Partager cette carte');button.type='button';button.style.cssText='min-height:40px;padding:8px 12px;border:1px solid #7693b1;border-radius:8px;background:#fff;color:#174e83;font:700 13px/1.3 system-ui;cursor:pointer';button.dataset.cimShareUrl=url;wrap.append(button);const status=el('p');status.style.cssText='color:#425b72;font-size:12px;margin:6px 0';status.hidden=true;status.setAttribute('role','status');wrap.append(status);let field;
 function message(t){status.hidden=false;status.textContent=t;}
 function manual(){if(!field){field=el('input');field.type='text';field.readOnly=true;field.setAttribute('aria-label','Lien à copier');field.value=url;field.style.cssText='width:100%;min-height:40px;box-sizing:border-box;font:12px system-ui;color:#17243a;border:1px solid #7693b1;border-radius:6px;padding:8px';wrap.append(field);}field.hidden=false;field.focus();field.select();message('Sélectionnez et copiez le lien pour le transmettre.');}
 button.addEventListener('click',async()=>{if(!isCurrent()||!wrap.isConnected)return;if(selection.kind==='address'&&selection.address?.liveBan)message('Le destinataire pourra confirmer la recherche IGN.');if(typeof navigator.share==='function'){try{await navigator.share({title:'CIM Data',url});if(isCurrent())message('Lien prêt à partager.');return;}catch(e){if(e?.name==='AbortError'){if(isCurrent())message('Partage annulé.');return;}}}if(navigator.clipboard&&typeof navigator.clipboard.writeText==='function'){try{await navigator.clipboard.writeText(url);if(isCurrent()&&wrap.isConnected)message('Lien copié. Collez-le dans votre message.');return;}catch{}}if(isCurrent()&&wrap.isConnected)manual();});parent.append(wrap);return wrap;}
window.CIMShareLink={mount,build,parseParcel,banOK,idOK,coords,resolveBan};
function home(){const host=document.querySelector('.cim-home-news');if(!host||host.querySelector('[data-cim-share]'))return;const w=mount(host,{kind:'home'});if(w)w.style.cssText='display:inline-block;margin:2px 0 0 5px';}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',home,{once:true});else home();
})();
