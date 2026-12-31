(()=>{
'use strict';
const base='demographie/',version='20261231-1';
const codeOK=c=>typeof c==='string'&&/^(?:[0-9]{5}|2[AB][0-9]{3})$/.test(c);
const arm=c=>/^132(?:0[1-9]|1[0-6])$|^751(?:0[1-9]|1[0-9]|20)$|^6938[1-9]$/.test(c);
const number=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const percent=x=>number(x)&&x<=100;
function validIndex(i){return i?.schema===1&&i.edition==='2023'&&i.geography==='2026-01-01'&&i.territories===34903&&i.parts&&i.age_groups?.length===6&&i.pcs_groups?.length===8&&i.sources?.population==='https://www.insee.fr/fr/statistiques/9006235'&&i.sources?.income==='https://www.insee.fr/fr/statistiques/8984752';}
function row(i,g,c){
 if(!validIndex(i)||!codeOK(c)||g?.schema!==1||g.geography!==i.geography||!g.rows)throw Error('Référentiel démographique incompatible');
 const x=g.rows[c];if(x==null)return null;
 if(!Array.isArray(x)||x.length!==6)throw Error('Indicateurs démographiques incomplets');
 const [population,age,bands,pcsBase,pcs,income]=x;
 if(!Number.isSafeInteger(population)||population<0||!(age===null||percent(age))||!(bands===null||(Array.isArray(bands)&&bands.length===6&&bands.every(percent)&&Math.abs(bands.reduce((a,b)=>a+b,0)-100)<=.31))||!(pcsBase===null||Number.isSafeInteger(pcsBase)&&pcsBase>=200)||!(pcs===null||(Array.isArray(pcs)&&pcs.length===8&&pcs.every(v=>v===null||percent(v))&&pcs.reduce((a,b)=>a+(b??0),0)<=100.41))||!(income===null||number(income))||(age===null)!==(bands===null)||(pcs===null)!==(pcsBase===null))throw Error('Indicateurs démographiques incohérents');
 return {population,age,bands,pcsBase,pcs,income,level:arm(c)?'ARM':'COM'};
}
function referenceRow(g,c){
 if(!codeOK(c)||g?.schema!==1||g.edition!=='2025'||g.geography!=='2026-01-01'||g.published!=='2026-12-17'||g.effective!=='2027-01-01'||g.territories!==34903||g.source!=='https://www.insee.fr/fr/statistiques/9178186?sommaire=9180920'||!g.rows)throw Error('Population de référence incompatible');
 const x=g.rows[c];if(x==null)return null;if(!Number.isSafeInteger(x)||x<0)throw Error('Population de référence incohérente');return x;
}
if(typeof module!=='undefined'&&module.exports){module.exports={validIndex,row,codeOK,arm,referenceRow};return;}
let index;const parts=new Map(),num=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:0}),ratio=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:1,minimumFractionDigits:1});
const el=(tag,t)=>{const a=document.createElement(tag);if(t!==undefined)a.textContent=t;return a;};
const pct=x=>x===null?'Non publié ici':ratio.format(x)+' %';
async function request(path,key){const r=await fetch(base+path+'?v='+encodeURIComponent(key),path.endsWith('.json')?{cache:'no-cache'}:{});if(!r.ok)throw Error('Insee HTTP '+r.status);return path.endsWith('.gz')?window.CIMGzip.json(new Uint8Array(await r.arrayBuffer())):r.json();}
async function get(c){if(!codeOK(c))return null;if(!index)index=request('index.json',version).catch(e=>{index=null;throw e;});const i=await index;if(!validIndex(i))throw Error('Index démographique invalide');const k=c[0],meta=i.parts[k];if(!meta)return null;if(meta.file!==k+'.json.gz'||!/^[a-f0-9]{64}$/.test(meta.sha256))throw Error('Référence de données invalide');if(!parts.has(k))parts.set(k,request(meta.file,meta.sha256.slice(0,12)).catch(e=>{parts.delete(k);throw e;}));return {data:row(i,await parts.get(k),c),index:i};}
let reference;
async function getReference(c){if(!reference)reference=request('population-2025.json.gz','d5221d4e6209').catch(e=>{reference=null;throw e;});return referenceRow(await reference,c);}
function line(parent,label,value){const p=el('p');p.style.cssText='margin:5px 0;font-size:13px';p.append(el('strong',label+' : '),document.createTextNode(value));parent.append(p);}
function card(parent,label,value,sub){const x=el('div');x.style.cssText='background:#edf5fb;border-radius:9px;padding:10px;flex:1 1 105px;min-width:0';const v=el('div',value);v.style.cssText='font-size:20px;font-weight:850;color:#144d82;margin:3px 0';x.append(el('strong',label),v,el('small',sub));parent.append(x);}
function source(parent,name,url){const a=el('a',name);a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.style.cssText='display:block;color:#1263ad;font-weight:650;margin-top:8px;overflow-wrap:anywhere';parent.append(a);}
function bar(parent,label,value){const p=el('div');p.style.cssText='margin:9px 0';const h=el('div');h.style.cssText='display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:13px';h.append(el('strong',label),el('span',pct(value)));p.append(h);if(value!==null){const track=el('div');track.style.cssText='height:7px;background:#dce6ef;border-radius:5px;margin:5px 0;overflow:hidden';track.setAttribute('aria-hidden','true');const fill=el('div');fill.style.cssText='height:100%;background:#3585ad;width:'+value+'%';track.append(fill);p.append(track);}parent.append(p);}
function mount(parent,c,current,point){if(!codeOK(c)||!parent)return;const d=el('details');d.dataset.cimDemographie='';d.style.cssText='border-top:1px solid #d5e0eb;margin:12px 0;padding-top:10px;color:#294968';const s=el('summary','Démographie et niveau de vie (Insee)');s.style.cssText='font-size:14px;font-weight:700;cursor:pointer;padding:7px 0;min-height:32px';const result=el('div');d.append(s,result);parent.append(d);let seq=0,loaded=false;
async function render(){const mine=++seq;d.dataset.state='loading';result.replaceChildren(el('p','Recherche des statistiques publiées…'));let bundle,ref;try{[bundle,ref]=await Promise.all([get(c),getReference(c).catch(()=>null)]);}catch{if(mine!==seq||!current()||!d.isConnected||!d.open)return;result.replaceChildren(el('p','Statistiques temporairement indisponibles. Fermez puis rouvrez le volet pour réessayer.'));d.dataset.state='error';return;}
if(mine!==seq||!current()||!d.isConnected||!d.open)return;result.replaceChildren();if(!bundle?.data){result.append(el('p','Aucune statistique de cette édition pour ce territoire. Les données absentes ne sont pas des zéros.'));d.dataset.state='unavailable';loaded=true;return;}const r=bundle.data,i=bundle.index;
result.append(el('p',(r.level==='ARM'?'Arrondissement municipal':'Commune entière')+' · statistiques territoriales, pas de renseignements sur les occupants de l’adresse.'));
const grid=el('div');grid.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin:8px 0';card(grid,'Population municipale',num.format(ref??r.population)+' habitants',ref===null?'Recensement détaillé 2023 (2025 indisponible ici)':'Référence 2025 · effet au 1/01/2027');card(grid,'Âge moyen',r.age===null?'Non publié ici':ratio.format(r.age)+' ans','Recensement 2023 · estimation');card(grid,'Niveau de vie médian',r.income===null?'Non publié ici':num.format(r.income)+' €','Par an et par unité de consommation · 2023');result.append(grid);
if(r.bands){const ages=el('details');ages.append(el('summary','Répartition par âge'));i.age_groups.forEach((g,k)=>bar(ages,g+' ans',r.bands[k]));result.append(ages);}
const pcs=el('details');pcs.append(el('summary','Catégories socioprofessionnelles (15 ans ou plus)'));if(r.pcs){line(pcs,'Population de référence',num.format(r.pcsBase));i.pcs_groups.forEach((g,k)=>bar(pcs,g,r.pcs[k]));}else pcs.append(el('p','Données non présentées pour les petits effectifs ou territoires en dessous de 2 000 habitants.'));pcs.append(el('small','Exploitation complémentaire ; catégories de moins de 200 personnes non affichées. Les parts masquées ne valent pas zéro.'));result.append(pcs);
if(ref!==null){source(result,'Source : Insee – populations de référence 2025','https://www.insee.fr/fr/statistiques/9178186?sommaire=9180920');result.append(el('small','Publié le 17/12/2026, géographie 2026. Paris, Lyon et Marseille : somme des arrondissements municipaux. Les répartitions d’âge et de PCS restent celles du recensement détaillé 2023 ; les revenus restent ceux de Filosofi 2023. Ne pas comparer directement les populations 2023 et 2025.'));}
const note=el('p','Le niveau de vie est le revenu disponible rapporté à la composition du ménage ; ce n’est ni le salaire moyen ni le revenu individuel. L’âge moyen est une estimation dans laquelle les 100 ans ou plus comptent pour 100.');note.style.cssText='font-size:12px;line-height:1.45';result.append(note);
source(result,'Source : Insee – recensement détaillé 2023 · https://www.insee.fr/fr/statistiques/9006235',i.sources.population);result.append(el('small','Publication mise à jour le 13/10/2026'));source(result,'Source : Insee – Filosofi 2 2023 · https://www.insee.fr/fr/statistiques/8984752',i.sources.income);result.append(el('small','Publication mise à jour le 06/08/2026'));result.append(el('small','Licence Ouverte 2.0 · données 2023 non directement comparables aux revenus 2012–2021.'));window.CIMDemographieIris?.mount(result,c,current,point);d.dataset.state='ready';loaded=true;}
d.addEventListener('toggle',()=>{if(d.open&&!loaded)render();else if(!d.open)seq++;});}
window.CIMDemographie={mount};
})();
