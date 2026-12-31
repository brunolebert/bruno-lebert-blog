(()=>{
'use strict';
const url='ecln/departements.json',version='20261231-ecln1';let catalogue;
const types=['all','collectif','individuel'],nf=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:0});
function department(code){return /^(?:[0-9]{5}|2[AB][0-9]{3})$/.test(String(code))?(String(code).startsWith('97')||String(code).startsWith('98')?String(code).slice(0,3):String(code).slice(0,2)):null;}
const counts=x=>Number.isInteger(x)&&x>=0&&x<=100000000;
const price=x=>x===null||x==='secret'||counts(x)&&x>0;
function validIndex(c){return c?.schema==='cim-ecln-departement-1'&&/^20\d\d-T[1-4]$/.test(c.latest)&&/^20\d\d-\d\d$/.test(c.edition)&&Array.isArray(c.periods)&&c.periods.length===5&&c.periods[0]===c.latest&&new Set(c.periods).size===5&&c.departements&&Object.keys(c.departements).length===c.department_count&&c.department_count===96&&c.source==='https://www.data.gouv.fr/datasets/donnees-departementales-sur-la-commercialisation-des-logements-neufs';}
function row(c,code){
 if(!validIndex(c))throw Error('Référentiel ECLN non conforme');const dep=department(code),x=c.departements[dep];if(!x)return null;
 if(typeof x.name!=='string'||!x.name||!x.periods||Object.keys(x.periods).length!==5)throw Error('Département ECLN non conforme');
 for(const p of c.periods){const t=x.periods[p];if(!t||Object.keys(t).length!==3)throw Error('Période ECLN non conforme');for(const k of types){const a=t[k];if(!Array.isArray(a)||a.length!==6||!a.slice(0,4).every(counts)||!a.slice(4).every(price)||a[1]===0&&a.slice(4).some(v=>typeof v==='number'))throw Error('Valeurs ECLN non conformes');}}
 return {name:x.name,dep,latest:c.latest,edition:c.edition,periods:c.periods,data:x.periods,source:c.source};
}
const fmtPeriod=p=>(p.endsWith('1')?'1er':p.slice(-1)+'ᵉ')+' trimestre '+p.slice(0,4);
function fmtPrice(v,unit){return typeof v==='number'?nf.format(v)+' '+unit:v==='secret'?'Non diffusé (secret statistique)':'Non renseigné';}
if(typeof module!=='undefined'&&module.exports){module.exports={department,validIndex,row,fmtPrice,fmtPeriod};return;}
const el=(tag,txt)=>{const a=document.createElement(tag);if(txt!==undefined)a.textContent=txt;return a;};
async function get(){catalogue=catalogue||fetch(url+'?v='+version,{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('ECLN HTTP '+r.status);return r.json();}).catch(e=>{catalogue=null;throw e;});return catalogue;}
function line(parent,label,value){const p=el('p');p.style.cssText='margin:5px 0;font-size:13px';p.append(el('strong',label+' : '),document.createTextNode(value));parent.append(p);}
function mount(parent,code,current){
 if(!department(code))return;const d=el('details');d.dataset.cimEcln='';d.style.cssText='border-top:1px solid #d5e0eb;margin:12px 0;padding-top:10px;color:#294968';const summary=el('summary','Marché du neuf (repère départemental)');summary.style.cssText='font-size:14px;font-weight:700;cursor:pointer;padding:7px 0;min-height:32px';const result=el('div');result.setAttribute('aria-live','polite');d.append(summary,result);parent.append(d);let loaded=false,seq=0;
 async function render(){const mine=++seq;d.dataset.state='loading';result.replaceChildren(el('p','Recherche des statistiques publiées…'));try{
  const x=row(await get(),String(code));if(mine!==seq||!current()||!d.isConnected||!d.open)return;result.replaceChildren();
  if(!x){result.append(el('p','Département non couvert par cette série métropolitaine. Cela ne signifie pas qu’aucun logement neuf n’est disponible.'));d.dataset.state='unavailable';loaded=true;return;}
  const a=x.data[x.latest],t=a.all,c=a.collectif,m=a.individuel;
  result.append(el('strong',x.name+' · '+fmtPeriod(x.latest)));
  line(result,'Logements disponibles à la vente (encours)',nf.format(t[3]));
  line(result,'Réservations du trimestre',nf.format(t[1]));
  line(result,'Prix moyen réservé TTC · collectif',fmtPrice(c[4],'€/m²'));
  line(result,'Prix moyen réservé TTC · individuel',fmtPrice(m[5],'€'));
  const detail=el('details');detail.append(el('summary','Mises en vente, annulations et comparaison sur un an'));
  line(detail,'Mises en vente du trimestre',nf.format(t[0]));line(detail,'Annulations après réservation',nf.format(t[2]));
  const previous=x.periods[4],old=x.data[previous];line(detail,fmtPeriod(previous)+' · encours',nf.format(old.all[3]));line(detail,'Réservations',nf.format(old.all[1]));line(detail,'Collectif · prix moyen TTC',fmtPrice(old.collectif[4],'€/m²'));line(detail,'Individuel · prix moyen TTC',fmtPrice(old.individuel[5],'€'));result.append(detail);
  const note=el('p','Repère sur l’ensemble du département, pas sur la commune ni une annonce en cours. Enquête ECLN auprès des programmes de cinq logements ou plus ; réservations, non actes DVF. Le stock est celui publié à la fin du trimestre, non une disponibilité vérifiée aujourd’hui.');note.style.cssText='font-size:12px;line-height:1.45';result.append(note);
  const aSource=el('a','Source SDES · ECLN, édition '+x.edition);aSource.href=x.source;aSource.target='_blank';aSource.rel='noopener noreferrer';result.append(aSource);loaded=true;d.dataset.state='ready';
 }catch{if(mine!==seq||!current()||!d.isConnected||!d.open)return;result.replaceChildren(el('p','Données du neuf temporairement indisponibles. Fermez puis rouvrez ce volet pour réessayer.'));d.dataset.state='error';}}
 d.addEventListener('toggle',()=>{if(d.open&&!loaded)render();else if(!d.open)seq++;});
}
window.CIMEcln={mount};
})();
