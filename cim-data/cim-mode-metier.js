(()=>{'use strict';
const LABELS={particulier:'Particulier',immobilier:'Conseiller immobilier',architecte:'Architecte',promoteur:'Promoteur',marchand:'Marchand de biens',fiscaliste:'Fiscaliste',autres:'Notaire',banque:'Banque & Courtier'};
const TARGETS={
 prix:{label:'Ventes et comparables',selector:'button',text:'Voir les ventes de cette parcelle'},
 autour:{label:'Comparables à proximité',selector:'button',text:'Comparer les ventes autour de cette parcelle'},
 bati:{label:'Bâtiments et caractéristiques',selector:'details[data-cim-batiments]'},
 urbanisme:{label:'Zonage et risques',selector:'#cimRisquesUrbanisme button'},
 patrimoine:{label:'Patrimoine et ABF',selector:'details[data-cim-patrimoine]'},
 permis:{label:'Permis et autorisations',selector:'details[data-cim-permis]'},
 fiscalite:{label:'Fiscalité locale',selector:'details[data-cim-fiscalite]'},
 habitat:{label:'Loyers et zonage ABC',selector:'details[data-cim-habitat]'},
 demographie:{label:'Démographie',selector:'details[data-cim-demographie]'},
 neuf:{label:'Marché du neuf',selector:'details[data-cim-ecln]'},
 droits:{label:'Droits des personnes morales',selector:'details[data-cim-propriete-morale]'},
 syndic:{label:'Syndic et mandat',selector:'details',summaryText:'Source et mandat du syndic'},
 historique:{label:'Historique des prix',selector:'details[data-cim-cerema-series]'},
 services:{label:'Services et activités',selector:'details[data-cim-address-services]'},
 credit:{label:'Financement immobilier',selector:'details[data-cim-credit-territoire]'}
};
const profiles={particulier:['prix','autour','bati','urbanisme','services','habitat'],immobilier:['prix','autour','syndic','bati','droits','habitat','historique'],architecte:['urbanisme','patrimoine','bati','permis','droits'],promoteur:['urbanisme','patrimoine','permis','demographie','neuf','droits'],marchand:['prix','autour','urbanisme','bati','droits','fiscalite'],fiscaliste:['fiscalite','habitat','neuf','droits'],autres:['droits','syndic','urbanisme','patrimoine','prix','permis'],banque:['credit','prix','historique','habitat','demographie','fiscalite']};
if(typeof module!=='undefined'&&module.exports){module.exports={LABELS,TARGETS,profiles};return;}
const right=document.getElementById('cim328-right'),tabs=right?.querySelector('.tabs');if(!right||!tabs)return;
const el=(tag,text)=>{const a=document.createElement(tag);if(text)a.textContent=text;return a;};
let role=null,signature='';
const box=el('details');box.id='cimModeTools';box.hidden=true;box.setAttribute('aria-label','Raccourcis métier');box.style.cssText='margin:5px 10px;padding:4px 8px;border:1px solid #c5d6e5;border-radius:8px;background:#f3f8fc;color:#173b5b';
const summary=el('summary');summary.style.cssText='min-height:36px;cursor:pointer;font-weight:700;line-height:36px;overflow-wrap:anywhere';
const note=el('p');note.style.cssText='font-size:12px;line-height:1.35;margin:5px 0';
const actions=el('div');actions.style.cssText='display:flex;flex-wrap:wrap;gap:6px;margin:6px 0';
const reset=el('button','Quitter le mode métier');reset.type='button';reset.style.cssText='border:0;background:transparent;color:#174e83;text-decoration:underline;min-height:44px;font-weight:700;cursor:pointer';
const status=el('p');status.setAttribute('role','status');status.style.cssText='margin:4px 0;font-size:12px';
box.append(summary,note,actions,status,reset);(right.querySelector('.right-head')||tabs).before(box);
function target(key){const q=TARGETS[key];const found=[...right.querySelectorAll(q.selector)].find(n=>!box.contains(n)&&(!q.text||n.textContent.trim()===q.text)&&(!q.summaryText||n.querySelector(':scope > summary')?.textContent.trim()===q.summaryText)&&!n.hidden&&n.getClientRects().length);if(found||key!=='syndic')return found;const live=right.querySelector('[data-cim-rnic-live] details');return live&&!live.hidden&&live.getClientRects().length?live:null;}
function refresh(){if(!role)return;const keys=profiles[role].filter(k=>target(k));const sig=role+'|'+keys.join(',');if(signature===sig)return;signature=sig;actions.replaceChildren();note.textContent=keys.length?'Accédez directement aux rubriques disponibles pour ce dossier. Toutes les autres données restent accessibles.':'Sélectionnez une adresse ou une parcelle pour afficher les raccourcis disponibles. Vous pouvez aussi changer d’onglet du dossier.';
for(const k of keys){const a=el('button',TARGETS[k].label);a.type='button';a.dataset.cimModeTarget=k;a.style.cssText='min-height:44px;padding:6px 9px;border:1px solid #b1c6dc;border-radius:7px;background:white;color:#174e83;font-weight:700;cursor:pointer;max-width:100%;overflow-wrap:anywhere';a.onclick=()=>{const t=target(k);if(!t){signature='';refresh();status.textContent='Cette rubrique n’est plus disponible dans le dossier courant.';return;}status.textContent='';if(t.tagName==='DETAILS'){t.open=true;t.querySelector('summary')?.focus({preventScroll:true});}else if(t.tagName==='BUTTON'&&!t.disabled){t.click();}box.open=false;t.scrollIntoView({block:'start',behavior:'auto'});};actions.append(a);}}
function activate(k){if(!(k in profiles))return false;role=k;signature='';box.hidden=false;box.dataset.role=k;summary.textContent='Mode '+LABELS[k]+' · raccourcis';status.textContent='';refresh();return true;}
function clear(){role=null;signature='';box.hidden=true;box.open=false;delete box.dataset.role;status.textContent='';actions.replaceChildren();}
reset.onclick=clear;box.addEventListener('toggle',()=>{if(box.open){signature='';refresh();}});new MutationObserver(records=>{if(records.some(r=>!box.contains(r.target)))refresh();}).observe(right,{childList:true,subtree:true});new MutationObserver(()=>{signature='';refresh();}).observe(right,{attributes:true,attributeFilter:['hidden']});
window.CIMModeMetier={activate,clear,get active(){return role}};
})();
