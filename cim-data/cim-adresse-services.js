(()=>{
'use strict';
const validCode=x=>typeof x==='string'&&/^(?:[0-9]{5}|2[AB][0-9]{3})$/.test(x);
const validId=(id,code)=>typeof id==='string'&&/^(?:[0-9]{5}|2[AB][0-9]{3})_[A-Za-z0-9]{4,6}_[0-9]{5}(?:_[A-Za-z0-9]+)?$/.test(id)&&(!code||id.startsWith(code+'_'));
const normal=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[-’']/g,' ').replace(/\s+/g,' ').trim();
const num=x=>normal(x).replace(/\s/g,'');
const clean=(x,max)=>typeof x==='string'&&x.trim().length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const finitePoint=(lon,lat)=>Number.isFinite(lon)&&Number.isFinite(lat)&&Math.abs(lon)<=180&&Math.abs(lat)<=90;
const rad=x=>x*Math.PI/180;
function distance(a,b){const x=Math.sin(rad(b.lat-a.latitude)/2)**2+Math.cos(rad(a.latitude))*Math.cos(rad(b.lat))*Math.sin(rad(b.lon-a.longitude)/2)**2;return 6371008.8*2*Math.asin(Math.sqrt(Math.max(0,Math.min(1,x))));}
function eligible(a){return !!(a&&validCode(a.code)&&/^\d{5}$/.test(a.postcode||'')&&clean(a.numero,16)&&/^\d+[a-z0-9]*$/.test(num(a.numero))&&clean(a.voie,100)&&clean(a.commune,100)&&finitePoint(a.longitude,a.latitude));}
function query(a){if(!eligible(a))return null;return [a.numero,a.voie,a.postcode,a.commune].join(' ');}
function exact(a,results){
 if(!eligible(a)||!Array.isArray(results)||results.length>8)return {status:'unavailable'};
 const match=results.filter(r=>r?.type==='housenumber'&&r.code===a.code&&r.postcode===a.postcode&&num(r.number)===num(a.numero)&&normal(r.street)===normal(a.voie)&&finitePoint(r.lon,r.lat)&&Number.isFinite(r.score)&&r.score>=.85&&r.score<=1&&validId(r.id,a.code)&&clean(r.label,160)&&distance(a,r)<=35);
 const ids=[...new Set(match.map(r=>r.id))];
 if(ids.length===1)return {status:'exact',address:match[0]};
 return {status:ids.length>1?'multiple':'unmatched'};
}
if(typeof module!=='undefined'&&module.exports){module.exports={validId,eligible,query,exact,distance};return;}
let pending=null;
function cancel(){pending?.abort();pending=null;}
function mount(parent,a,current,handlers){
 if(!eligible(a)||validId(a.banId,a.code)||!window.CIMBanLive?.search)return;
 const box=document.createElement('section');box.setAttribute('data-cim-address-services','');box.style.cssText='padding:8px 0;border-bottom:1px solid #d5e0eb';
 const label=document.createElement('p');label.textContent='Fibre et DPE : adresse à vérifier';label.style.cssText='font-size:13px;font-weight:650;margin:4px 0';
 const button=document.createElement('button');button.type='button';button.textContent='Vérifier cette adresse (IGN)';button.style.cssText='min-height:44px;padding:8px 12px;border:1px solid #9db9dd;border-radius:9px;background:#fff;color:#153a66;font-weight:650;cursor:pointer';
 const note=document.createElement('small');note.textContent='Recherche de l’adresse postale auprès de l’IGN, puis des diagnostics ADEME et des déclarations ARCEP. La parcelle ou le logement ne sont pas déduits.';
 const info=document.createElement('p');info.setAttribute('role','status');info.style.cssText='font-size:13px;margin:6px 0;color:#294968';
 box.append(label,button,note,info);parent.append(box);
 button.addEventListener('click',async()=>{
  if(button.disabled||!current())return;cancel();const ctl=new AbortController();pending=ctl;button.disabled=true;info.textContent='Vérification en cours…';box.dataset.state='loading';
  const timer=setTimeout(()=>ctl.abort(),16000);
  try{
   const result=exact(a,await window.CIMBanLive.search(query(a),ctl.signal));
   if(!current()||pending!==ctl)return;
   if(result.status!=='exact'){box.dataset.state=result.status;info.textContent=result.status==='multiple'?'Plusieurs identifiants IGN correspondent. Aucun diagnostic ou raccordement n’est attribué.':'Aucune adresse postale concordante trouvée ; consultez les sources officielles.';button.disabled=false;return;}
   label.textContent='Adresse postale retrouvée par l’IGN';info.textContent=result.address.label+' · correspondance postale, pas une identification cadastrale.';box.dataset.state='ready';button.remove();
   const id=result.address.id;handlers.fibre(box,id);handlers.dpe(box,id);
  }catch{if(current()&&pending===ctl){box.dataset.state='error';info.textContent='Service IGN temporairement indisponible. Réessayez.';button.disabled=false;}}
  finally{clearTimeout(timer);if(pending===ctl)pending=null;}
 });
}
window.CIMAdresseServices={mount,cancel,validId};
})();
