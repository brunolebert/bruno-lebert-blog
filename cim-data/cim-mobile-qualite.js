(()=>{
'use strict';
const ROOT='mobile-qualite/',VERSION='20261231-arcep2026',OPS=['Orange','Bouygues Telecom','Free','SFR'];
const SOURCE='https://data.arcep.fr/mobile/mesures_qualite_arcep/2026/Metropole/';
const METRICS={down:['Débit descendant','Mbit/s','≥ 30 Mbit/s'],up:['Débit montant','Mbit/s','≥ 3 Mbit/s'],latency:['Latence','ms','≤ 50 ms'],web5:['Pages web en moins de 5 s'],voice:['Appels sans perturbation'],sms:['SMS en moins de 10 s'],video:['Vidéos de qualité correcte'],ott:['Appels via application sans perturbation']};
function scope(code){
 code=String(code??'');
 if(!/^(?:\d{5}|2[AB]\d{3})$/.test(code)||!(/^(?:0[1-9]|[1-8]\d|9[0-5]|2[AB])$/.test(code.slice(0,2))))return null;
 const parent=/^132(0[1-9]|1[0-6])$/.test(code)?'13055':/^751(0[1-9]|1[0-9]|20)$/.test(code)?'75056':/^6938[1-9]$/.test(code)?'69123':code;
 return{code:parent,dep:parent.slice(0,2),parent:parent!==code,name:parent==='13055'?'Marseille':parent==='75056'?'Paris':parent==='69123'?'Lyon':'Commune sélectionnée'};
}
function validateIndex(j){if(j?.schema!==1||j.edition!==2026||JSON.stringify(j.operators)!=='["Orange","Bouygues","Free","SFR"]'||!j.departements||!j.parts)throw Error('Index qualité mobile invalide');for(const [d,k] of Object.entries(j.departements))if(!/^(?:\d{2}|2[AB])$/.test(d)||!/^\d$/.test(k)||!j.parts[k]?.departements.includes(d))throw Error('Index qualité mobile incomplet');return j;}
function validateArea(a){
 if(!a||typeof a!=='object')throw Error('Repères mobiles invalides');
 for(const [sit,m] of Object.entries(a)){if(!['int','ext'].includes(sit))throw Error('Situation invalide');for(const [key,value] of Object.entries(m)){const [n,rows]=value||[];if(!METRICS[key]||!Number.isInteger(n)||n<3||!Array.isArray(rows)||rows.length!==4)throw Error('Échantillon invalide');for(const r of rows){const [valid,missing,v,threshold]=r||[];if(!Array.isArray(r)||r.length!==4||!Number.isInteger(valid)||valid<10||!Number.isInteger(missing)||missing<0||!Number.isFinite(v)||v<0)throw Error('Résultat invalide');if(METRICS[key].length===3){if(!Number.isInteger(threshold)||threshold<0||threshold>valid)throw Error('Seuil invalide');}else if(!Number.isInteger(v)||v>valid||threshold!==null)throw Error('Taux invalide');}}}
 return a;
}
if(typeof module!=='undefined'&&module.exports){module.exports={scope,validateIndex,validateArea};return;}
let ip=null;const cache=new Map();
async function index(){if(!ip)ip=fetch(ROOT+'index.json?v='+VERSION).then(r=>{if(!r.ok)throw Error('Index indisponible');return r.json();}).then(validateIndex).catch(e=>{ip=null;throw e;});return ip;}
async function load(sc){const j=await index(),g=j.departements[sc.dep];if(!g)return {};if(!cache.has(g)){cache.set(g,fetch(ROOT+g+'.json.gz?v='+VERSION).then(async r=>{if(!r.ok)throw Error('Groupe indisponible');return window.CIMGzip.json(new Uint8Array(await r.arrayBuffer()));}).catch(e=>{cache.delete(g);throw e;}));}const all=await cache.get(g);const part=all?.[sc.dep];if(!part||Object.keys(part).length===0)throw Error('Groupe incomplet');return part;}
const el=(tag,text)=>{const a=document.createElement(tag);if(text)a.textContent=text;return a;};
const nf=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:1});
const pct=(a,b)=>nf.format(100*a/b)+' %';
function sourceLink(p){const a=el('a','Consulter les mesures officielles Arcep 2026');a.href=SOURCE;a.target='_blank';a.rel='noopener noreferrer';a.style.cssText='display:block;color:#1263ad;margin-top:8px';p.append(a);}
function metricLine(p,key,m,i,detail=false){const def=METRICS[key],r=m[1][i],val=def.length===3?nf.format(r[2])+' '+def[1]:pct(r[2],r[0]);const row=el('p');row.style.cssText='margin:5px 0;font:13px/1.35 system-ui;color:#183a59';row.append(el('strong',def[0]+' : '),document.createTextNode(val));p.append(row);if(detail){const t=el('small',(def.length===3?pct(r[3],r[0])+' '+def[2]+' · ':'')+r[0]+' mesures valides, '+m[0]+' zones de test communes'+(r[1]?', '+r[1]+' valeur(s) absente(s)':''));t.style.cssText='display:block;color:#52677b';p.append(t);}}
function mount(parent,code,isCurrent=()=>true){
 const sc=scope(code);if(!sc)return;
 const d=el('details');d.dataset.cimMobileQualite='';d.style.cssText='margin:8px 0;padding:9px;border:1px solid #d5e0eb;border-radius:8px;background:#fff;color:#183a59';const s=el('summary','Qualité du réseau mobile (appels, SMS, Internet)');s.style.cssText='cursor:pointer;min-height:32px;font-weight:650';const box=el('div');d.append(s,box);parent.append(d);
 d.addEventListener('toggle',async()=>{if(!d.open||d.dataset.state==='ready'||d.dataset.state==='loading')return;box.replaceChildren(el('p','Consultation des repères Arcep…'));d.dataset.state='loading';try{const data=await load(sc);if(!d.isConnected||!isCurrent())return;const a=data[sc.code]?validateArea(data[sc.code]):null,b=data['D'+sc.dep]?validateArea(data['D'+sc.dep]):null;box.replaceChildren();
 const intro=el('p','Campagne de mesures Arcep, mai–août 2026. Repères de la zone testée, pas de mesure à cette adresse ni de garantie dans ce logement.');intro.style.cssText='font-size:13px;margin:6px 0';box.append(intro);
 if(!a&&!b){box.append(el('p','Pas d’échantillon comparable suffisant dans cette commune et ce département.'));sourceLink(box);d.dataset.state='ready';return;}
 const options=el('div');options.style.cssText='display:flex;flex-wrap:wrap;gap:6px;margin:8px 0';const area=el('select');area.setAttribute('aria-label','Échelle des mesures mobiles');area.style.cssText='min-height:38px;max-width:100%;flex:1';const areaName=sc.parent?sc.name+' (ensemble de la commune)':sc.name;
 for(const [value,title,exists] of [['c',areaName,a],['d','Département',b]]){if(exists){const o=el('option',title);o.value=value;area.append(o);}}
 const sit=el('select');sit.setAttribute('aria-label','Situation des mesures mobiles');sit.style.cssText='min-height:38px;max-width:100%;flex:1';const cards=el('div');cards.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:7px';const message=el('p');message.style.cssText='font-size:12px;color:#425b72';options.append(area,sit);box.append(options,message,cards);
 function fill(){const data=area.value==='c'?a:b;const prev=sit.value;sit.replaceChildren();for(const [v,t] of [['int','À l’intérieur'],['ext','À l’extérieur']])if(data?.[v]){const o=el('option',t);o.value=v;sit.append(o);}if([...sit.options].some(o=>o.value===prev))sit.value=prev;render();}
 function render(){cards.replaceChildren();const obj=(area.value==='c'?a:b)?.[sit.value];message.textContent=area.value==='d'?(a?'Repère départemental choisi.':'Échantillon communal insuffisant : repère départemental seulement.'):(sc.parent?'Mesures de la commune entière, non de l’arrondissement.':'Mesures dans la commune, non à cette adresse.');if(!obj)return;for(let i=0;i<OPS.length;i++){const card=el('section');card.style.cssText='min-width:0;padding:8px;border:1px solid #d5e0eb;border-radius:7px;background:#f8fbff';card.append(el('strong',OPS[i]));const keys=['down','web5','voice'].filter(k=>obj[k]);for(const k of keys)metricLine(card,k,obj[k],i);const more=el('details');more.append(el('summary','Détail et échantillons'));for(const k of Object.keys(METRICS))if(obj[k])metricLine(more,k,obj[k],i,true);card.append(more);cards.append(card);} }
 area.addEventListener('change',fill);sit.addEventListener('change',render);fill();const note=el('small','Comparaison sur au moins 3 zones de test communes et 10 mesures valides pour chacun des quatre opérateurs, par indicateur. Débits médians, y compris les débits nuls. Aucun classement global, les résultats varient selon le lieu et l’appareil.');note.style.cssText='display:block;color:#52677b;margin-top:7px';box.append(note);sourceLink(box);d.dataset.state='ready';
 }catch{if(d.isConnected&&isCurrent()){box.replaceChildren(el('p','Source temporairement indisponible ; aucun résultat n’est déduit. Refermez puis rouvrez pour réessayer.'));sourceLink(box);d.dataset.state='error';}}});
}
window.CIMMobileQualite={mount};
})();
