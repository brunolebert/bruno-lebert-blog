(()=>{
'use strict';
const ROOT='credit/credit-departements.json?v=20270101-oct26',SOURCE='https://www.banque-france.fr/fr/statistiques/credit/credits-dans-les-regions-francaises-2026-10',OLD='https://www.banque-france.fr/fr/statistiques/credit/credits-dans-les-regions-francaises-2025-10';
const nf=n=>new Intl.NumberFormat('fr-FR',{minimumFractionDigits:1,maximumFractionDigits:1}).format(n);
function dep(code){const c=String(code??'');return /^(?:0[1-9]|[1-8]\d|9[0-5]|2[AB])\d{3}$/.test(c)?c.slice(0,2):null;}
function validate(j){
 if(j?.source!=='Banque de France – Centralisations financières territoriales'||j.precision_million_eur!==100||JSON.stringify(j.periods)!=='["2025-10","2026-10"]'||JSON.stringify(j.publication_dates)!=='["2025-12-23","2026-12-23"]'||Object.keys(j.departments||{}).length!==96)throw Error('Édition crédit invalide');
 for(const [d,r] of Object.entries(j.departments)){if(!/^(?:0[1-9]|[1-8]\d|9[0-5]|2[AB])$/.test(d)||d==='20'||typeof r.name!=='string'||!r.name.trim()||[r.housing_million_eur,r.real_estate_million_eur].some(a=>!Array.isArray(a)||a.length!==2||a.some(v=>!Number.isInteger(v)||v<0||v%100))||r.housing_million_eur.some((v,i)=>v>r.real_estate_million_eur[i]))throw Error('Valeur crédit invalide '+d);}
 return j;
}
function lookup(j,code){return j.departments[dep(code)]||null;}
if(typeof module!=='undefined'&&module.exports){module.exports={dep,validate,lookup};return;}
let pending=null;
function data(){if(!pending)pending=fetch(ROOT).then(r=>{if(!r.ok)throw Error('Source indisponible');return r.json();}).then(validate).catch(e=>{pending=null;throw e;});return pending;}
function el(tag,text){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;}
function link(box,title,url){const a=el('a',title);a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.style.cssText='display:block;color:#1263ad;margin-top:8px';box.append(a);}
function mount(parent,code,isCurrent=()=>true){
 if(!dep(code))return;const d=el('details');d.dataset.cimCreditTerritoire='';d.style.cssText='margin:8px 0;padding:9px;border:1px solid #d5e0eb;border-radius:8px;background:#fff;color:#183a59';const s=el('summary','Financement immobilier · repères départementaux');s.style.cssText='cursor:pointer;min-height:32px;font-weight:650';const box=el('div');d.append(s,box);parent.append(d);
 d.addEventListener('toggle',async()=>{if(!d.open||['loading','ready'].includes(d.dataset.state))return;d.dataset.state='loading';box.replaceChildren(el('p','Consultation des encours bancaires publiés…'));try{
 const j=await data();if(!d.isConnected||!isCurrent())return;const r=lookup(j,code);if(!r){box.replaceChildren(el('p','Aucun encours disponible pour ce département dans cette édition.'));d.dataset.state='ready';return;}
 box.replaceChildren(el('strong',r.name+' ('+dep(code)+')'),el('p','Encours de crédits à l’habitat des guichets bancaires du département'));
 const a=el('div',nf(r.housing_million_eur[1]/1000)+' Md€');a.style.cssText='font-size:24px;font-weight:750;color:#174e83;margin:5px 0';box.append(a,el('p','Octobre 2026 · '+nf(r.housing_million_eur[0]/1000)+' Md€ en octobre 2025'));
 const more=el('details');more.append(el('summary','Ensemble des crédits immobiliers'),el('p',nf(r.real_estate_million_eur[1]/1000)+' Md€ en octobre 2026 ; '+nf(r.real_estate_million_eur[0]/1000)+' Md€ en octobre 2025.'));box.append(more);
 const caveat=el('p','Montants restant dus, non corrigés des variations saisonnières, arrondis à 0,1 Md€. Le département est celui du guichet bancaire, pas celui du bien acheté. Ce ne sont ni les nouveaux prêts accordés, ni un taux d’acceptation, ni une indication de solvabilité. Les transferts de portefeuille ou l’organisation des réseaux peuvent modifier ces encours.');caveat.style.cssText='font-size:13px;color:#52677b';box.append(caveat,el('small','Source : site institutionnel de la Banque de France, publications du 23 décembre 2026 et du 23 décembre 2025.'));
 link(box,'Publication octobre 2026',SOURCE);link(box,'Publication octobre 2025',OLD);d.dataset.state='ready';
 }catch(e){if(d.isConnected&&isCurrent()){box.replaceChildren(el('p','Source temporairement indisponible. Refermez puis rouvrez pour réessayer.'));link(box,'Publication Banque de France',SOURCE);d.dataset.state='error';}}});
}
window.CIMCreditTerritoire={mount};
})();
