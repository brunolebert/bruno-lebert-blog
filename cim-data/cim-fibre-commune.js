(()=>{
'use strict';
const ROOT='fibre-communes/',VERSION='2026_T3',CACHE_VERSION='2026_T3-224c3a2f8727dd43ce77e3e4',codeOK=c=>typeof c==='string'&&/^(?:[0-9]{5}|2[AB][0-9]{3})$/.test(c);
function communeCode(c){
 if(!codeOK(c))return null;
 if(/^132(?:0[1-9]|1[0-6])$/.test(c))return '13055';
 if(/^751(?:0[1-9]|1[0-9]|20)$/.test(c))return '75056';
 if(/^6938[1-9]$/.test(c))return '69123';
 return c;
}
function departement(c){return c.startsWith('97')?c.slice(0,3):c.slice(0,2);}
function validatedRow(row){
 if(!Array.isArray(row)||row.length!==16||typeof row[0]!=='string'||!row[0].trim()||!Number.isInteger(row[1])||row[1]<0||row.slice(2).some(v=>!Number.isInteger(v)||v<0||v>row[1]))throw Error('Statistiques communales invalides');
 return row;
}
function percent(n,total){if(!Number.isInteger(total)||total<=0||!Number.isInteger(n)||n<0||n>total)return null;return Math.round(n/total*1000)/10;}
function readRow(row){const r=validatedRow(row);return {nom:r[0],total:r[1],ftth:r[2],coax:r[3],cuivre:r[4],thdr:r[5],fixe4g:r[6],hdr:r[7],sat:r[8],hd:r[10],thd30:r[13],thd100:r[14],thd1g:r[15]};}
if(typeof module!=='undefined'&&module.exports){module.exports={communeCode,departement,validatedRow,percent,readRow};return;}
let catalogue=null;const cache=new Map();
async function get(path){const r=await fetch(ROOT+path+'?v='+CACHE_VERSION);if(!r.ok)throw Error('Statistiques ARCEP indisponibles');return r.json();}
async function load(code){
 const c=communeCode(code);if(!c)return null;
 catalogue=catalogue||get('catalogue.json').catch(e=>{catalogue=null;throw e;});
 const cat=await catalogue;if(cat.schema!=='cim-fibre-communes-catalogue-1'||cat.edition!==VERSION)throw Error('Édition ARCEP incohérente');
 const dep=departement(c),meta=cat.depts.find(x=>x.dep===dep);if(!meta)return null;
 if(!cache.has(dep)){cache.set(dep,get(dep+'.json').catch(e=>{cache.delete(dep);throw e;}));while(cache.size>6)cache.delete(cache.keys().next().value);}
 const d=await cache.get(dep);if(d.schema!=='cim-fibre-communes-1'||d.edition!==cat.edition||d.date!==cat.date||Object.keys(d.rows).length!==meta.count)throw Error('Lot ARCEP incohérent');
 if(!d.rows[c])return null;return {...readRow(d.rows[c]),date:cat.date,communeCode:c,parent:c!==code};
}
const el=(tag,text)=>{const a=document.createElement(tag);if(text!=null)a.textContent=text;return a;};
const nf=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:1});
function rate(n,total){const p=percent(n,total);return p===null?'Non calculable':nf.format(p)+' %';}
function row(parent,label,value){const p=el('p');p.style.cssText='font-size:13px;margin:6px 0;color:#294968';p.append(el('strong',label+' : '),document.createTextNode(value));parent.append(p);}
function link(parent){const a=el('a','Vérifier une adresse sur Ma connexion internet (ARCEP)');a.href='https://maconnexioninternet.arcep.fr/';a.target='_blank';a.rel='noopener noreferrer';a.style.cssText='display:block;color:#1263ad;margin-top:8px;font-size:12px';parent.append(a);}
function mount(parent,code,isCurrent){
 if(!communeCode(code))return;
 const d=el('details');d.dataset.cimFibreCommune='';d.style.cssText='border-top:1px solid #d5e0eb;margin:12px 0;padding-top:10px;color:#294968';
 const s=el('summary','Internet dans la commune (repère ARCEP)');s.style.cssText='font-size:14px;font-weight:700;cursor:pointer;padding:7px 0;min-height:32px';d.append(s);
 const out=el('div');out.setAttribute('aria-live','polite');d.append(out);let seq=0,loaded=false;
 async function render(){const mine=++seq;d.dataset.state='loading';out.replaceChildren(el('p','Recherche du repère communal…'));
  try{
   const r=await load(code);if(mine!==seq||!isCurrent()||!d.isConnected||!d.open)return;out.replaceChildren();
   if(!r||!r.total){out.append(el('p','Repère communal non disponible dans cette édition.'));link(out);d.dataset.state='unavailable';loaded=true;return;}
   row(out,'Territoire',r.nom+(r.parent?' (ensemble de la commune, pas de l’arrondissement)':''));
   row(out,'Locaux éligibles à la fibre (FTTH)',rate(r.ftth,r.total)+' · '+nf.format(r.ftth)+' / '+nf.format(r.total)+' locaux');
   row(out,'Offre déclarée ≥ 1 Gbit/s',rate(r.thd1g,r.total)+' des locaux');
   const more=el('details');more.append(el('summary','Autres possibilités de connexion'));for(const [label,n] of [['Câble coaxial',r.coax],['Cuivre (DSL)',r.cuivre],['Radio très haut débit',r.thdr],['4G fixe',r.fixe4g],['Radio haut débit',r.hdr],['Satellite',r.sat],['Offre déclarée ≥ 100 Mbit/s',r.thd100]])row(more,label,rate(n,r.total));out.append(more);
   const p=el('p','Source : ARCEP, Ma connexion internet · situation au '+r.date.split('-').reverse().join('/')+'. Tous locaux ; les technologies peuvent se cumuler. Ces taux ne confirment ni l’éligibilité de cette adresse ni le débit réellement obtenu.');p.style.cssText='font-size:12px;line-height:1.45;margin:8px 0';out.append(p);link(out);d.dataset.state='ready';loaded=true; 
  }catch(e){if(mine!==seq||!isCurrent()||!d.isConnected||!d.open)return;out.replaceChildren(el('p','Repère communal temporairement indisponible.'));link(out);d.dataset.state='error';}
 }
 d.addEventListener('toggle',()=>{if(d.open&&!loaded)render();else if(!d.open)seq++;});parent.append(d);
}
window.CIMFibreCommune={load,mount};
})();
