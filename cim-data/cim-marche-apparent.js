(()=>{
'use strict';
const kinds=['Appartement','Maison'],sources=['Particulier','Professionnel','Non précisé'];
const codeOK=x=>typeof x==='string'&&/^(?:[0-9]{5}|2[AB][0-9]{3})$/.test(x);
function validDate(x){if(typeof x!=='string'||!/^20\d\d-\d\d-\d\d$/.test(x))return false;const d=Date.parse(x+'T00:00:00Z');return Number.isFinite(d)&&new Date(d).toISOString().slice(0,10)===x;}
function todayLocal(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function number(x){if(typeof x!=='string'&&typeof x!=='number'||typeof x==='string'&&!x.trim())return NaN;return Number(String(x).trim().replace(',','.'));}
function normalize(input,today){
 if(!validDate(today)||!kinds.includes(input?.kind)||!sources.includes(input.source)||!validDate(input.date)||input.date>today)throw Error('Indiquez le type, l’origine et une date de constat non future.');
 const price=number(input.price),surface=number(input.surface);
 if(!Number.isInteger(price)||price<1||price>100000000||!Number.isFinite(surface)||surface<1||surface>10000)throw Error('Renseignez le prix demandé en euros et la surface habitable en m².');
 const area=String(input.area||'').trim();if(area.length>80||/[<>\u0000-\u001f]/.test(area))throw Error('Localisation indicative trop longue ou invalide.');
 let url='';if(String(input.url||'').trim()){
  try{const u=new URL(String(input.url).trim());if(u.protocol!=='https:'||u.username||u.password||!u.hostname.includes('.')||u.href.length>500)throw Error();u.search='';u.hash='';url=u.href;}catch{throw Error('Utilisez un lien public HTTPS, sans coordonnées personnelles ni identifiant de connexion.');}
 }
 return {kind:input.kind,source:input.source,date:input.date,price,surface:Math.round(surface*100)/100,area,url};
}
function unit(r){return Math.round(r.price/r.surface);}
function isOld(r,today){return Date.parse(today+'T00:00:00Z')-Date.parse(r.date+'T00:00:00Z')>30*86400000;}
function summaries(rows,today){
 return kinds.map(kind=>{const a=rows.filter(r=>r.kind===kind&&!isOld(r,today)).map(unit).sort((a,b)=>a-b);const n=a.length,m=n<2?null:n%2?a[(n-1)/2]:Math.round((a[n/2-1]+a[n/2])/2);return {kind,n,median:m};});
}
function csvCell(x){let s=String(x??'');if(/^[\s\u0000-\u001f]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
function exportCsv(rows,code,today){const header=['Code territoire','Type','Origine','Date constatée','Prix demandé EUR','Surface habitable m²','Prix demandé EUR/m²','Localisation indicative','Source URL sans paramètres','État à vérifier'];return '\ufeff'+[header,...rows.map(r=>[code,r.kind,r.source,r.date,r.price,r.surface,unit(r),r.area,r.url,isOld(r,today)?'Plus de 30 jours : à vérifier':'Saisie personnelle : disponibilité non vérifiée'])].map(a=>a.map(csvCell).join(';')).join('\r\n')+'\r\n';}
if(typeof module!=='undefined'&&module.exports){module.exports={normalize,unit,isOld,summaries,exportCsv,codeOK};return;}
const drafts=new Map();let sequence=0;
const nf=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:0});
function el(tag,txt){const x=document.createElement(tag);if(txt!=null)x.textContent=txt;return x;}
function dateFr(x){return x.split('-').reverse().join('/');}
function euro(x){return nf.format(x)+' €';}
function mount(parent,before){
 if(parent.querySelector('[data-cim-marche-apparent]'))return;
 const d=el('details');d.dataset.cimMarcheApparent='';d.style.cssText='border-top:1px solid #c8d8e9;margin:12px 0;padding-top:10px';
 const h=el('summary','Marché apparent · mes annonces');h.style.cssText='font-size:14px;font-weight:750;color:#183a59;cursor:pointer;padding:7px 0;min-height:32px';d.append(h);
 const context=el('p','Sélectionnez une commune ou une adresse.');context.style.cssText='font-weight:650;font-size:12px;margin:6px 0';
 const intro=el('p','Ajoutez vos propres annonces pour comparer les prix demandés. Elles restent privées dans cette page et ne sont ni extraites d’un site ni transmises à CIM Data. Les ventes signées DVF sont séparées.');intro.style.cssText='font-size:12px;line-height:1.45;margin:6px 0';d.append(context,intro);
 const form=el('form');form.hidden=true;form.style.cssText='margin-top:8px;display:grid;gap:8px';form.hidden=true;
 const make=(tag,label)=>{const l=el('label');l.style.cssText='display:grid;gap:3px;font-size:12px;font-weight:650';const x=el(tag);x.setAttribute('aria-label',label);x.style.cssText='width:100%;min-height:40px;padding:7px;box-sizing:border-box;border:1px solid #94adc5;background:white;color:#193e60;border-radius:6px;font-size:14px';l.append(el('span',label),x);form.append(l);return x;};
 const kind=make('select','Bien à comparer');for(const v of kinds){const o=el('option',v);o.value=v;kind.append(o);}
 const origin=make('select','Origine de l’annonce');for(const v of sources){const o=el('option',v);o.value=v;origin.append(o);}
 const price=make('input','Prix demandé (€)');price.type='number';price.min='1';price.max='100000000';price.step='1';price.inputMode='numeric';price.required=true;
 const surface=make('input','Surface habitable (m²)');surface.type='number';surface.min='1';surface.max='10000';surface.step='0.01';surface.inputMode='decimal';surface.required=true;
 const when=make('input','Date de constat');when.type='date';when.required=true;when.value=todayLocal();when.max=todayLocal();
 const area=make('input','Rue ou quartier approximatif (facultatif)');area.type='text';area.maxLength=80;area.placeholder='Sans nom ni coordonnées personnelles';
 const url=make('input','Lien public de l’annonce (facultatif)');url.type='url';url.maxLength=500;url.placeholder='https://…';
 const submit=el('button','Ajouter à mon comparatif');submit.type='submit';submit.style.cssText='width:100%;min-height:44px;background:#1468ab;border:0;border-radius:8px;color:white;font-weight:700;cursor:pointer';form.append(submit);
 const message=el('p');message.setAttribute('aria-live','polite');message.style.cssText='font-size:12px;margin:7px 0';const result=el('div');result.dataset.cimApparentRows='';result.style.cssText='margin-top:8px';
 const actions=el('div');actions.style.cssText='display:flex;flex-wrap:wrap;gap:6px';const save=el('button','Exporter CSV');save.type='button';const clear=el('button','Effacer ce secteur');clear.type='button';for(const b of [save,clear])b.style.cssText='min-height:40px;border:1px solid #94adc5;background:white;color:#193e60;border-radius:7px;padding:6px 9px;font-weight:650';actions.append(save,clear);d.append(form,message,result,actions);if(before?.parentElement===parent)parent.insertBefore(d,before);else parent.append(d);
 let code='',label='',clearConfirm=false;
 function setScope(next,title){if(!codeOK(next)){code='';label='';}else{code=next;label=String(title||next);}context.textContent=code?'Secteur : '+label:'Sélectionnez une commune ou une adresse.';form.hidden=!code;form.style.display=code?'grid':'none';message.textContent='';clearConfirm=false;clear.textContent='Effacer ce secteur';paint();}
 function setContextFromCurrent(){
  const p=window.CIMCadastreMarseille?.getSelection?.(),a=window.CIMExternalAddress,t=window.CIMSelectedTerritory;
  const c=String(p?.code||p?.idu?.slice(0,5)||a?.code||t?.code||'');
  setScope(c,a?.commune||t?.commune||'');
 }
 function list(){return drafts.get(code)||[];}
 function paint(){
  result.replaceChildren();const rows=list(),today=todayLocal();actions.hidden=!code||!rows.length;actions.style.display=actions.hidden?'none':'flex';if(!code)return;
  if(!rows.length){result.append(el('p','Aucune annonce ajoutée dans ce secteur.'));return;}
  result.append(el('strong',rows.length+' annonce'+(rows.length===1?'':'s')+' saisie'+(rows.length===1?'':'s')));
  for(const s of summaries(rows,today)){if(s.median!==null){const p=el('p',s.kind+'s · médiane des '+s.n+' prix demandés constatés depuis 30 jours : '+euro(s.median)+'/m²');p.style.cssText='font-size:12px;font-weight:650;margin:6px 0';result.append(p);}}
  const people=el('small','Comparatif de vos saisies, non exhaustif. La disponibilité des annonces n’est pas vérifiée. Aucune estimation automatique.');result.append(people);
  const wrap=el('div');wrap.style.cssText='display:grid;gap:7px;margin:8px 0';
  for(const row of rows.slice().sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id)){
   const card=el('article');card.dataset.apparentId=String(row.id);card.style.cssText='padding:9px;border:1px solid #d5e0eb;background:white;border-radius:8px;overflow-wrap:anywhere';
   card.append(el('strong',row.kind+' · '+euro(row.price)),el('p',row.surface.toLocaleString('fr-FR')+' m² · '+euro(unit(row))+'/m² demandé'),el('small',row.source+' · '+dateFr(row.date)+(isOld(row,today)?' · À revérifier (> 30 j)':'')));
   if(row.area)card.append(el('p',row.area));
   if(row.url){const a=el('a','Ouvrir la source');a.href=row.url;a.target='_blank';a.rel='noopener noreferrer';a.style.cssText='display:block;color:#1263ad;margin:6px 0;font-size:12px';card.append(a);}
   const remove=el('button','Retirer');remove.type='button';remove.setAttribute('aria-label','Retirer l’annonce '+row.id);remove.style.cssText='display:block;min-height:36px;border:0;background:white;color:#9a3426;font-weight:650';remove.addEventListener('click',()=>{drafts.set(code,list().filter(r=>r.id!==row.id));paint();});card.append(remove);wrap.append(card);
  }
  result.append(wrap);
 }
 form.addEventListener('submit',e=>{e.preventDefault();message.textContent='';if(!code)return;try{
  const row=normalize({kind:kind.value,source:origin.value,price:price.value,surface:surface.value,date:when.value,area:area.value,url:url.value},todayLocal()),rows=list();
  if(rows.length>=50)throw Error('Maximum 50 annonces dans ce secteur. Retirez une ligne avant d’en ajouter.');
  if(rows.some(r=>r.kind===row.kind&&r.price===row.price&&r.surface===row.surface&&r.date===row.date&&r.url===row.url&&r.area===row.area&&r.source===row.source))throw Error('Cette observation est déjà présente.');
  drafts.set(code,[...rows,{...row,id:++sequence}]);price.value='';surface.value='';area.value='';url.value='';message.textContent='Annonce ajoutée. Aucune donnée envoyée.';paint();
 }catch(err){message.textContent=err.message||'Saisie invalide.';}});
 clear.addEventListener('click',()=>{if(!clearConfirm){clearConfirm=true;clear.textContent='Confirmer l’effacement';return;}drafts.delete(code);clearConfirm=false;clear.textContent='Effacer ce secteur';paint();});
 save.addEventListener('click',()=>{if(!code||!list().length)return;const b=new Blob([exportCsv(list(),code,todayLocal())],{type:'text/csv;charset=utf-8'}),u=URL.createObjectURL(b),a=el('a');a.href=u;a.download='marche-apparent-'+code+'-'+todayLocal()+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);});
 window.addEventListener('cim:territory-selected',e=>{const t=e.detail?.territory;setScope(String(t?.code||''),t?.commune);});
 window.addEventListener('cim:address-selected',e=>{const a=e.detail?.address;setScope(String(a?.code||''),a?.commune);});
 window.addEventListener('cim:parcel-requested',e=>{const p=e.detail,t=window.CIMSelectedTerritory;setScope(String(p?.code||p?.idu?.slice(0,5)||''),t?.code===p?.code?t?.commune:'');});
 window.addEventListener('cim:reset-selection',()=>setScope('',''));
 setContextFromCurrent();
}
window.CIMMarcheApparent={mount};
})();
