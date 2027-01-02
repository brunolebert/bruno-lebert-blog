(function(){
"use strict";
if(window.CIMContextLayersV2Ready)return;
window.CIMContextLayersV2Ready=true;


const CATEGORIES=[
 ["Logements sociaux · RPLS","hlm",[]],
 ["Bâtiments repérés · parc social 2026","socialbat",[]],
 ["Lieux de culte","culte",[
  '["amenity"="place_of_worship"]'
 ]],
 ["Services publics","public",[
  '["amenity"~"townhall|post_office|library|courthouse|social_facility|public_building"]',
  '["office"="government"]'
 ]],
 ["Parcs et jardins","parcs",[
  '["leisure"~"park|garden|playground"]'
 ]],
 ["Vétérinaires","veterinaires",[
  '["amenity"="veterinary"]'
 ]],
 ["Écoles et enseignement","ecoles",[
  '["amenity"~"school|kindergarten|college|university"]'
 ]],
 ["Hôpitaux et cliniques","hopitaux",[
  '["amenity"~"hospital|clinic"]'
 ]],
 ["Médecins et pharmacies","sante",[
  '["amenity"~"doctors|dentist|pharmacy"]',
  '["healthcare"~"doctor|physiotherapist|midwife"]'
 ]],
 ["Transports publics","transports",[
  '["highway"="bus_stop"]',
  '["railway"~"station|halt|tram_stop|subway_entrance"]',
  '["amenity"="bus_station"]'
 ]],
 ["Sécurité et secours","securite",[
  '["amenity"~"police|fire_station"]'
 ]],
 ["Culture et patrimoine","culture",[
  '["tourism"~"museum|gallery|attraction"]',
  '["amenity"~"theatre|arts_centre"]'
 ]],
 ["Commerces de proximité","commerces",[
  '["shop"~"supermarket|convenience|bakery|butcher|greengrocer|deli|fishmonger"]'
 ]],
 ["Sports et loisirs","sports",[
  '["leisure"~"sports_centre|pitch|swimming_pool|fitness_centre"]'
 ]]
];

const LAYER_PREF_KEY='cim.layers.public.v1';
const LAYER_IDS=new Set(['qpv',...CATEGORIES.map(c=>c[1])]);
function parseLayerPrefs(raw){
 if(typeof raw!=='string'||raw.length>1024)return null;
 try{const p=JSON.parse(raw);if(!p||p.v!==1||Object.keys(p).some(k=>!['v','ids'].includes(k))||!Array.isArray(p.ids)||p.ids.length>LAYER_IDS.size||new Set(p.ids).size!==p.ids.length||p.ids.some(k=>!LAYER_IDS.has(k)))return null;return p.ids.slice();}catch(e){return null;}
}
function loadLayerPrefs(){try{return parseLayerPrefs(window.localStorage.getItem(LAYER_PREF_KEY));}catch(e){return null;}}
function saveLayerPrefs(ids){try{const raw=JSON.stringify({v:1,ids});if(!parseLayerPrefs(raw))return false;window.localStorage.setItem(LAYER_PREF_KEY,raw);return window.localStorage.getItem(LAYER_PREF_KEY)===raw;}catch(e){return false;}}
function forgetLayerPrefs(){try{window.localStorage.removeItem(LAYER_PREF_KEY);return window.localStorage.getItem(LAYER_PREF_KEY)===null;}catch(e){return false;}}
let layerPrix=null,layerPoi=null;
let nationalMarkers=null;
let prixEnabled=true;
let active=new Set();
let version=0;
let statusNode=null;
let menuReady=false;let poiAbort=null,poiTimer=null;

function euros(n){
 return Math.round(n).toLocaleString("fr-FR")+" €/m²";
}
const PALETTE=["#15966c","#65c044","#f0db35","#f39a35","#dc514d"],NATIONAL=[2000,3000,4000,5500];let scale={name:"France · repère national",limits:NATIONAL,palette:PALETTE,n:0,relative:false,kind:"Appartement",period:"2026_S1",scope:null};
function color(p){if(p===null||!Number.isFinite(p)||p<=0)return "#9ca3af";let i=scale.limits.findIndex(x=>Math.round(p)<x);return scale.palette[i<0?scale.palette.length-1:i];}
function ranks(values){const a=values.filter(x=>Number.isFinite(x)&&x>0).sort((a,b)=>a-b),unique=[...new Set(a.map(Math.round))];if(unique.length<2)return null;const rank=[];for(let i=1;i<Math.min(5,unique.length);i++){const pos=Math.min(unique.length-1,Math.floor(i*unique.length/Math.min(5,unique.length)));rank.push(unique[pos]);}const limits=[...new Set(rank)],palette=Array.from({length:limits.length+1},(_,i)=>PALETTE[Math.round(i*4/limits.length)]);return {limits,palette};}
window.CIMPriceScale={color,get:()=>({...scale,limits:[...scale.limits],palette:[...scale.palette]})};

function init(){
 const map=window.CIMMap;
 const L=window.L;
 const menu=document.getElementById("cimLayersMenu");
 if(!map||!L||!menu||menuReady)return;
 menuReady=true;

 const existing=document.getElementById("cimPublicLayers");
 if(existing)existing.remove();

 const group=document.createElement("section");
 group.id="cimPublicLayers";
 group.style.cssText=
  "border-top:1px solid #dce4ee;padding-top:9px;margin-top:9px";

 const heading=document.createElement("strong");
 heading.textContent="Quartier et environnement";
 heading.style.cssText="display:block;margin-bottom:8px;font-size:12px";
 group.append(heading);
 const qpv=menu.querySelector('input[aria-label*="quartiers prioritaires" i]');const qpvLabel=qpv?.closest('label');if(qpvLabel){const status=qpvLabel.nextElementSibling;group.append(qpvLabel);if(status&&status.tagName==='DIV'){group.append(status);const sync=()=>{status.hidden=!qpv.checked;};qpv.addEventListener('change',sync);sync();}}

 const inputs=new Map();

 for(const [label,id] of CATEGORIES){
  const row=document.createElement("label");
  row.style.cssText=
   "display:flex;align-items:center;gap:8px;margin:8px 0;cursor:pointer";
  const box=document.createElement("input");
  box.type="checkbox";
  box.checked=false;
  box.dataset.cimCategory=id;
  box.style.cssText="width:16px;height:16px;flex:none";
  const text=document.createElement("span");
  text.textContent=label;
  row.append(box,text);
  group.append(row);
  if(id==='hlm'){const note=document.createElement('small');note.hidden=true;note.style.cssText='color:#526174;line-height:1.35';note.append('Effectifs au 1er janvier 2025, pas une carte des immeubles. Sources : ');for(const [name,url] of [['Insee IRIS','https://www.insee.fr/fr/statistiques/9057420'],['SDES communes','https://www.statistiques.developpement-durable.gouv.fr/54-millions-de-logements-locatifs-sociaux-en-france-au-1er-janvier-2025'],['IGN contours','https://www.data.gouv.fr/datasets/contours-iris-r-2']]){const a=document.createElement('a');a.textContent=name;a.href=url;a.target='_blank';a.rel='noopener noreferrer';note.append(a,' · ');}group.append(note);box.addEventListener('change',()=>{note.hidden=!box.checked;});}
  if(id==='socialbat'){const note=document.createElement('details');note.id='cimSocialSource';note.hidden=true;note.style.cssText='color:#526174;line-height:1.35;font-size:11px';const summary=document.createElement('summary');summary.textContent='● Plein : sûr · ◌ Contour : probable · © TempoGéo (ODbL)';note.append(summary);const desc=document.createElement('p');desc.textContent='Bâtis du parc social 2026, © TempoGéo — d’après le RPLS (SDES), les fichiers des personnes morales (DGFiP), SIRENE (INSEE), la BD TOPO (IGN), la Base Adresse Nationale et le Référentiel National des Bâtiments — ODbL 1.0. Repérage statistique, non juridique. Annexes et incertains exclus ; un point n’est pas un logement.';note.append(desc);for(const [name,url] of [['Source et méthode','https://www.data.gouv.fr/datasets/batiments-du-parc-du-logement-social-2026/'],['Base dérivée ouverte','social-buildings/README.txt'],['ODbL 1.0','https://opendatacommons.org/licenses/odbl/1-0/']]){const a=document.createElement('a');a.textContent=name;a.href=url;a.target='_blank';a.rel='noopener noreferrer';note.append(a,' · ');}group.append(note);box.addEventListener('change',()=>{note.hidden=!box.checked;if(!box.checked)note.open=false;});}
  inputs.set(id,box);
  box.addEventListener("change",()=>{
   if(box.checked)active.add(id);
   else active.delete(id);
   schedulePoi();
  });
 }

 // Voluntary preferences: never activate a stored layer when the map opens.
 const pref=document.createElement('details');pref.dataset.cimPublicLayerMemory='';pref.style.cssText='border-top:1px solid #d5e0eb;border-bottom:1px solid #d5e0eb;padding:4px 0;margin:6px 0';
 const prefTitle=document.createElement('summary');prefTitle.textContent='Mes couches quartier et environnement';prefTitle.style.cssText='min-height:44px;box-sizing:border-box;padding:9px 0;font-weight:700;cursor:pointer';pref.append(prefTitle);
 const desc=document.createElement('p');desc.textContent='Enregistrez vos choix sur cet appareil, puis appliquez-les quand vous en avez besoin. La carte ne charge rien de plus à l’ouverture.';desc.style.cssText='font-size:12px;line-height:1.35';pref.append(desc);
 const localInputs=new Map(inputs);if(qpv)localInputs.set('qpv',qpv);
 const memoryStatus=document.createElement('p');memoryStatus.setAttribute('role','status');memoryStatus.style.cssText='font-size:12px;color:#526174;line-height:1.35';
 const makeButton=(label,fn)=>{const a=document.createElement('button');a.type='button';a.textContent=label;a.style.cssText='display:block;width:100%;min-height:44px;margin:4px 0;padding:6px;border:1px solid #b1c6dc;border-radius:6px;background:#edf5fb;color:#174e83;font-weight:700;cursor:pointer';a.addEventListener('click',fn);return a;};
 const refreshMemory=()=>{const v=loadLayerPrefs();apply.disabled=v===null;forget.disabled=v===null;memoryStatus.textContent=v===null?'Aucune préférence enregistrée.':v.length+' couche(s) mémorisée(s).';};
 const save=makeButton('Mémoriser les couches activées',()=>{const ids=[...localInputs].filter(([k,c])=>c.checked).map(([k])=>k);if(saveLayerPrefs(ids))refreshMemory();else memoryStatus.textContent='Mémorisation indisponible sur cet appareil.';});
 const apply=makeButton('Appliquer mes couches',()=>{const ids=loadLayerPrefs();if(ids===null){refreshMemory();return;}const selected=new Set(ids);for(const [k,c] of localInputs)if(!selected.has(k)&&c.checked){c.checked=false;c.dispatchEvent(new Event('change',{bubbles:true}));}for(const [k,c] of localInputs)if(selected.has(k)&&!c.checked){c.checked=true;c.dispatchEvent(new Event('change',{bubbles:true}));}memoryStatus.textContent='Préférences appliquées à la carte.';});
 const forget=makeButton('Oublier mes couches',()=>{if(forgetLayerPrefs())refreshMemory();else memoryStatus.textContent='Suppression indisponible sur cet appareil.';});
 pref.append(save,apply,forget,memoryStatus);heading.after(pref);refreshMemory();

 statusNode=document.createElement("div");
 statusNode.setAttribute("role","status");
 statusNode.style.cssText=
  "font-size:11px;color:#64748b;margin-top:9px;line-height:1.4";
 statusNode.textContent="Choisir une ou plusieurs catégories";
 group.append(statusNode);const retry=document.createElement("button");retry.type="button";retry.textContent="Réessayer les équipements";retry.addEventListener("click",schedulePoi);group.append(retry);const resetLayers=document.createElement("button");resetLayers.type="button";resetLayers.textContent="Réinitialiser couches";resetLayers.id="cimResetLayers";resetLayers.addEventListener("click",()=>{for(const box of menu.querySelectorAll("input[type=checkbox]"))if(box.checked){box.checked=false;box.dispatchEvent(new Event("change"));}active.clear();schedulePoi();});group.append(resetLayers);menu.append(group);


 const pane=map.createPane("cimTerritorialPrices"); pane.style.zIndex=350;
 const compact=document.createElement("aside");
 compact.id="cimPriceLegendCompact2026";
 compact.setAttribute("aria-label","Prix médians résidentiels");
 compact.style.cssText="position:absolute;left:8px;bottom:15px;z-index:850;background:#fff;border:1px solid #bac9dc;border-radius:8px;padding:8px 9px;max-width:205px;box-shadow:0 2px 8px #0002;font:11px/1.35 system-ui;color:#172b48;display:none;pointer-events:none";
 const nf=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:0});let market={},nav=[],quarterFeatures=[];let extraMarkers=null;
 const byCity=[['Paris','75056',c=>/^751(0[1-9]|1[0-9]|20)$/.test(c)],['Lyon','69123',c=>/^6938[1-9]$/.test(c)],['Marseille','13055',c=>/^132(0[1-9]|1[0-6])$/.test(c)],['Bordeaux','33063',c=>c==='33063'],['Nantes','44109',c=>c==='44109']];
 const publicName=code=>{const t=nav.find(x=>x.code===code);if(/^132(0[1-9]|1[0-6])$/.test(code)){let n=Number(code.slice(-2));return 'Marseille '+n+(n===1?'er':'e')+' · '+String(13000+n)}if(/^751(0[1-9]|1[0-9]|20)$/.test(code)){let n=Number(code.slice(-2));return 'Paris '+n+(n===1?'er':'e')+' · '+String(75000+n)}if(/^6938[1-9]$/.test(code)){let n=Number(code.slice(-1));return 'Lyon '+n+(n===1?'er':'e')+' · '+String(69000+n)}return t?.commune||'Zone non identifiée';};
 const info=(code,k=scale.kind,p=scale.period)=>market[code]?.[k]?.[p]||{n:0,mediane:null,pending:!market[code]};const extendedLabels={'12M':'juil. 2025–juin 2026 (12 mois)','18M':'janv. 2025–juin 2026 (18 mois)','5A':'juil. 2021–juin 2026 (5 ans)'};const periodLabel=()=>extendedLabels[scale.period]|| (scale.period==='2026_S1'?'janv.–juin 2026':scale.period==='5 ans'?'juil. 2021–juin 2026 (5 ans)':'2025');
 const boundsFor=ts=>{const b=L.latLngBounds([]);for(const t of ts){if(t.emprise?.length===4)b.extend([[t.emprise[1],t.emprise[0]],[t.emprise[3],t.emprise[2]]]);}return b;};
 function currentCity(){if(map.getZoom()<9)return null;const p=map.getCenter(),selected=String(window.CIMSelectedTerritory?.code||window.CIMExternalAddress?.code||'');
 const ext=window.CIMSelectedTerritory,adr=window.CIMExternalAddress;
 const selectedCity=byCity.find(city=>(city[1]===selected||city[2](selected))&&(()=>{const b=boundsFor(nav.filter(t=>city[2](t.code)));return b.isValid()&&map.getBounds().intersects(b.pad(.03));})());
 if(selectedCity)return selectedCity;
 const exact=nav.find(t=>t.code===selected);if(exact&&boundsFor([exact]).isValid()&&map.getBounds().intersects(boundsFor([exact])))return [exact.commune,exact.code,c=>c===exact.code];
 if(ext?.external&&!nav.some(t=>t.code===ext.code)&&boundsFor([ext]).contains(p))return [ext.commune,ext.code,c=>c===ext.code];
 if(adr?.liveBan&&!nav.some(t=>t.code===adr.code)&&map.getBounds().contains([adr.latitude,adr.longitude]))return [adr.commune,adr.code,c=>c===adr.code];for(const city of byCity){const b=boundsFor(nav.filter(t=>city[2](t.code)));if(b.isValid()&&b.pad(.03).contains(p))return city;}
 const candidates=nav.filter(t=>t.emprise?.length===4&&boundsFor([t]).contains(p));const t=candidates.find(t=>t.code===selected)||candidates.sort((a,b)=>Math.hypot((a.centre?.lat??p.lat)-p.lat,(a.centre?.lon??p.lng)-p.lng)-Math.hypot((b.centre?.lat??p.lat)-p.lat,(b.centre?.lon??p.lng)-p.lng))[0];return t?[t.commune,t.code,c=>c===t.code]:null;}
 let irisLayer=null,irisData=null,irisPromise=null,irisCode=null,irisPending=null,irisFailure=null,irisExtended=null,irisExtendedPromise=null,irisChoice=null,irisExtendedFailure=false;
 const irisPane=map.createPane('cimIrisPrice');irisPane.style.zIndex=361;
 function irisRecord(f,k,p){return (extendedLabels[p]?irisExtended:irisData)?.statistics?.[f.properties.territoire]?.[f.properties.code]?.[k]?.[p]||{n:0,mediane:null};}
 function loadExtended(){if(irisExtended||irisExtendedFailure)return Promise.resolve();if(irisExtendedPromise)return irisExtendedPromise;return irisExtendedPromise=fetch('prix-iris-extended.json.gz?v=20270101-idf50').then(async r=>{if(!r.ok)throw Error('HTTP '+r.status);return window.CIMGzip.json(new Uint8Array(await r.arrayBuffer()));}).then(x=>{if(x.schema!=='cim-prix-iris-rolling-1'||!x.statistics)throw Error('Schéma IRIS élargi');irisExtended=x;}).catch(()=>{irisExtendedFailure=true;});}
 function syncIris(city,kind,period){const code=city?.[1];const built=city&&byCity.some(c=>c[1]===code),extra=window.CIMIrisPriceExtra?.has(code);if(!city||built||(!extra&&!nav.some(t=>t.code===code))){if(irisLayer){map.removeLayer(irisLayer);irisLayer=null;}irisCode=null;irisPending=null;return;}
 if(irisCode===code||irisPending===code||irisFailure===code)return;
 if(irisLayer){map.removeLayer(irisLayer);irisLayer=null;}irisCode=null;irisPending=code;irisFailure=null;
 irisPromise=irisPromise||fetch('prix-iris-statistiques.json.gz?v=20270101-idf50').then(async r=>{if(!r.ok)throw Error('HTTP '+r.status);const bytes=new Uint8Array(await r.arrayBuffer());return window.CIMGzip.json(bytes);}).then(x=>{if(x.schema!=='cim-prix-iris-1')throw Error('Schéma IRIS');irisData=x;return x;}).catch(e=>{irisPromise=null;throw e;});
 irisPromise.then(async x=>{if(irisPending!==code)return;if(!x.statistics[code]){irisCode=code;irisPending=null;priceVisibility();return;}const t=nav.find(t=>t.code===code);let provided;if(extra){provided=await window.CIMIrisPriceExtra.load(code);}else{if(!window.CIMRpls||!t)throw Error('Contours indisponibles');provided=(await window.CIMRpls.load(t.emprise)).features;}if(irisPending!==code)return;const features=provided.filter(f=>f.properties.territoire===code&&f.properties.scope==='IRIS'&&x.statistics[code]?.[f.properties.code]);if(features.length!==Object.keys(x.statistics[code]).length)throw Error('Contours incomplets');await loadExtended();if(irisPending!==code)return;irisLayer=L.geoJSON({type:'FeatureCollection',features},{pane:'cimIrisPrice',style:f=>irisStyle(f),onEachFeature:(f,l)=>l.bindTooltip(()=>{const r=irisRecord(f,scale.kind,scale.period);const n=document.createElement('span');n.textContent=f.properties.nom+' · '+(r.mediane==null?'Échantillon insuffisant ('+r.n+' ventes)':euros(r.mediane)+' · '+r.n+' ventes')+' · '+periodLabel();return n;})}).addTo(map);irisCode=code;irisPending=null;priceVisibility();}).catch(e=>{if(irisPending!==code)return;irisPending=null;irisFailure=code;console.warn('Prix IRIS',e);priceVisibility();});
 }
 function irisStyle(f){const r=irisRecord(f,scale.kind,scale.period);return {color:r.mediane==null?'#7c8790':'#fff',weight:1,opacity:.85,fillColor:r.mediane==null?'#9ca3af':color(r.mediane),fillOpacity:r.mediane==null?.23:.48};}
 function useScale(){const prev=window.CIMQuartierNational?.state();const kind=prev?.kind||'Appartement',requested=prev?.period||'2026_S1';let period=requested,fallback=false,communeOnly=false;const city=currentCity();if(irisChoice&&(irisChoice.code!==city?.[1]||irisChoice.kind!==kind||irisChoice.requested!==requested))irisChoice=null;let values=[],alternate=[],name='France · repère national',scope=null,median=null,total=0;const altPeriod=period==='2026_S1'?'2025':'2026_S1';syncIris(city,kind,period);if(city){const [label,id,match]=city;scope=id;const q=quarterFeatures.filter(f=>f.properties.commune===label);if(q.length){values=q.map(f=>f.properties.marches?.[kind]?.[period]?.mediane);alternate=q.map(f=>f.properties.marches?.[kind]?.[altPeriod]?.mediane);name=label+' · quartiers';total=q.length;}else if(irisCode===id&&irisLayer){const zones=irisLayer.getLayers();if(irisChoice&&irisExtended?.statistics?.[id])period=irisChoice.period;
 else if(window.CIMIrisPriceExtra?.has(id)&&irisExtended?.statistics?.[id]){
  const nFor=p=>zones.filter(l=>Number.isFinite(irisRecord(l.feature,kind,p).mediane)).length;
  if(nFor(period)<2){const target=[altPeriod,'18M','5A'].find(p=>nFor(p)>=2);if(target){period=target;fallback=period!==requested;}}
 }
 values=zones.map(l=>irisRecord(l.feature,kind,period).mediane);alternate=zones.map(l=>irisRecord(l.feature,kind,altPeriod).mediane);name=label+' · secteurs IRIS';total=zones.length;}else{values=nav.filter(t=>match(t.code)).map(t=>info(t.code,kind,period).mediane);name=label+(values.length>1?' · arrondissements':' · commune');communeOnly=values.length===1&&nav.some(t=>t.code===id);if(communeOnly&&!Number.isFinite(values[0])){for(const t of ['2025','5 ans']){const d=info(id,kind,t);if(d.n>=30&&Number.isFinite(d.mediane)){period=t;fallback=period!==requested;values=[d.mediane];break;}}}}median=info(id,kind,period).mediane;}
 const extended=!!extendedLabels[period];const r=ranks(values),n=values.filter(x=>Number.isFinite(x)&&x>0).length;const altN=alternate.filter(x=>Number.isFinite(x)&&x>0).length;scale={name,total,altN,altPeriod,fallback,communeOnly,requested,extended,limits:scope&&!communeOnly?(r?.limits||[]):NATIONAL,palette:scope&&!communeOnly?(r?.palette||['#5d819c']):PALETTE,n,relative:!!scope&&!!r&&!communeOnly,kind,period,scope,median,external:!!scope&&!nav.some(t=>t.code===scope)&&!byCity.some(c=>c[1]===scope),loading:scope===irisPending,failed:scope===irisFailure};}
 let legendMinimized=false,lastLegendSignature=null;
 function legend(){const irisAvailable=!!(irisLayer&&irisCode===scale.scope&&irisExtended?.statistics?.[scale.scope]);const irisContext=irisAvailable?JSON.stringify([scale.scope,scale.kind,scale.requested,scale.period]):'';const signature=JSON.stringify([scale,irisAvailable]);if(compact.childElementCount&&lastLegendSignature===signature)return;const previousOpen=compact.querySelector('details')?.open===true;const previousIrisOpen=compact.querySelector('[data-cim-iris-periods]')?.open===true;const sameIrisContext=!!irisContext&&compact.dataset.irisContext===irisContext;lastLegendSignature=signature;compact.dataset.irisContext=irisContext;compact.replaceChildren();compact.dataset.scope=scale.scope?'local':'national';compact.style.pointerEvents='auto';const title=document.createElement('strong');title.textContent='Prix au m² · '+scale.name;compact.append(title);const caption=document.createElement('div');caption.textContent=(scale.kind==='Appartement'?'Appartements':'Maisons')+' · '+periodLabel();caption.style.cssText='font-size:11px;color:#4d627c;margin:4px 0 6px';compact.append(caption);const a=scale.limits;let rows=compact;
 if(!scale.scope){const strip=document.createElement('div');strip.style.cssText='display:flex;gap:2px;height:9px;margin:4px 0;border-radius:4px;overflow:hidden';strip.setAttribute('aria-hidden','true');for(const c of scale.palette){const sw=document.createElement('span');sw.style.cssText='flex:1;background:'+c;strip.append(sw);}const ends=document.createElement('div');ends.style.cssText='display:flex;justify-content:space-between;font-size:11px';ends.innerHTML='<span>Moins cher</span><span>Plus cher</span>';compact.append(strip,ends);const details=document.createElement('details');details.open=previousOpen;const s=document.createElement('summary');s.textContent='Tranches de prix';details.append(s);compact.append(details);rows=details;}
 if(a.length){const labels=['Moins de '+nf.format(a[0]),...a.slice(1).map((x,i)=>nf.format(a[i])+' à '+nf.format(x-1)),nf.format(a[a.length-1])+' et plus'];for(const [i,l] of labels.entries()){const row=document.createElement('div');row.style.cssText='display:flex;align-items:center;gap:6px;margin:3px 0';const sw=document.createElement('span');sw.style.cssText='width:11px;height:11px;border:1px solid #87949f;background:'+scale.palette[i];const t=document.createElement('span');t.textContent=l+(i===0?' · moins cher':i===labels.length-1?' · plus cher':'');row.append(sw,t);rows.append(row);}}else{const row=document.createElement('div');row.textContent=scale.loading?'Secteurs en cours de chargement…':scale.median==null?(scale.external?'Carte des prix locaux non intégrée':'Prix médian communal indisponible'):'Médiane commune : '+euros(scale.median);compact.append(row);}
 const note=document.createElement('small');note.textContent=(scale.communeOnly?(scale.fallback?'Période élargie automatiquement, faute de 30 ventes sur la période choisie. ':'')+(scale.median==null?'Prix communal indisponible. ':'Médiane communale : '+euros(scale.median)+'. ')+ 'Couleur selon les tranches nationales, sans estimation par parcelle. ':scale.relative?(scale.fallback?'Période élargie automatiquement, faute de secteurs comparables sur la période choisie. ':'')+'Classement relatif : '+scale.n+(scale.total?' / '+scale.total:'')+' zones avec prix. ':scale.scope?(scale.external?'Aucun prix extrapolé. ':scale.loading?'':scale.failed?'Secteurs temporairement indisponibles. ':(scale.total?scale.n+' / '+scale.total+' zones avec prix. ':'Pas assez de secteurs comparables. ')):'Référence nationale fixe. ')+'≥30 ventes par zone ; gris = aucune vente ou échantillon insuffisant.';note.style.display='block';rows.append(note);if(!scale.extended&&scale.total&&scale.altN>scale.n){const b=document.createElement('button');b.type='button';b.dataset.cimPricePeriodAlternative='';b.style.cssText='display:block;width:100%;min-height:44px;border:1px solid #7693b1;border-radius:6px;margin-top:5px;background:#edf5fb;color:#173a60;font-weight:700;cursor:pointer';b.textContent=(scale.altPeriod==='2025'?'Voir l’année 2025':'Voir janv.–juin 2026')+' · '+scale.altN+' / '+scale.total+' zones';b.onclick=()=>{irisChoice=null;window.CIMQuartierNational?.select(scale.kind,scale.altPeriod);};rows.append(b);}
 if(irisAvailable){const d=document.createElement('details');d.open=sameIrisContext?previousIrisOpen:scale.extended;d.dataset.cimIrisPeriods='';const sum=document.createElement('summary');sum.textContent='Élargir la période';d.append(sum);const controls=[['',scale.requested==='2025'?'Année 2025':'Janv.–juin 2026'],['12M','12 mois'],['18M','18 mois'],['5A','5 ans']];for(const [p,label] of controls){const n=irisLayer.getLayers().filter(l=>Number.isFinite(irisRecord(l.feature,scale.kind,p||scale.requested).mediane)).length,b=document.createElement('button');b.type='button';b.dataset.cimIrisPeriod=p||'standard';b.setAttribute('aria-pressed',String((p||scale.requested)===scale.period));b.style.cssText='display:block;width:100%;min-height:44px;border:1px solid #7693b1;border-radius:6px;margin-top:3px;background:#edf5fb;color:#173a60;cursor:pointer';b.textContent=label+' · '+n+' / '+scale.total+' zones';b.onclick=()=>{irisChoice=p||window.CIMIrisPriceExtra?.has(scale.scope)?{code:scale.scope,kind:scale.kind,requested:scale.requested,period:p||scale.requested}:null;priceVisibility();};d.append(b);}rows.append(d);}
 const body=document.createElement('div');body.id='cimPriceLegendBody';while(compact.firstChild)body.append(compact.firstChild);
 const toggle=document.createElement('button');toggle.type='button';toggle.setAttribute('aria-controls',body.id);toggle.style.cssText='display:block;width:100%;min-height:32px;text-align:left;background:#edf5fb;color:#17365d;border:0;border-radius:5px;font:700 11px system-ui;cursor:pointer;margin-bottom:3px';
 const show=()=>{body.hidden=legendMinimized;body.style.display=legendMinimized?'none':'';toggle.setAttribute('aria-expanded',String(!legendMinimized));toggle.textContent=legendMinimized?'Afficher la légende +':'Masquer la légende ×';};toggle.addEventListener('click',()=>{legendMinimized=!legendMinimized;show();});compact.append(toggle,body);show();
}
 map.getContainer().append(compact);
 function fitPriceLegend(){const h=map.getContainer().querySelector('.leaflet-control-attribution')?.getBoundingClientRect().height||0;const offset=Math.max(15,Math.ceil(h)+8);compact.style.setProperty('bottom',offset+'px','important');}
 map.on('resize',fitPriceLegend);map.on('moveend',fitPriceLegend);if(typeof ResizeObserver==='function'){const at=map.getContainer().querySelector('.leaflet-control-attribution');if(at)new ResizeObserver(fitPriceLegend).observe(at);}
 fitPriceLegend();L.DomEvent.disableClickPropagation(compact);L.DomEvent.disableScrollPropagation(compact);window.addEventListener('cim:quartiers-ready',()=>{if(layerPrix)priceVisibility();else if(window.CIMQuartierNational?.state()?.enabled){legend();compact.style.display='block';fitPriceLegend();}});
 window.CIMDeptPrices?.setup(map,menu,priceVisibility);
 window.CIMMunicipalPrices?.setup(map,menu,priceVisibility);
 function syncNationalMarkers(){if(!layerPrix)return;if(!nationalMarkers)nationalMarkers=L.layerGroup().addTo(map);nationalMarkers.clearLayers();if(!extraMarkers)extraMarkers=L.layerGroup().addTo(map);extraMarkers.clearLayers();const z=map.getZoom(), known=new Set(layerPrix.getLayers().map(l=>String(l.feature.properties.code)));
 if(z>=8){const bounds=map.getBounds();for(const t of nav){if(known.has(t.code)||!t.centre||!bounds.contains([t.centre.lat,t.centre.lon]))continue;const r=info(t.code);const point=L.circleMarker([t.centre.lat,t.centre.lon],{radius:5,weight:1,color:'#42617e',fillColor:color(r.mediane),fillOpacity:.85});point.bindTooltip(publicName(t.code)+' · '+(r.mediane==null?'Données insuffisantes ('+r.n+' ventes retenues)':euros(r.mediane))+' · point indicatif');point.on('click',()=>map.fitBounds([[t.emprise[1],t.emprise[0]],[t.emprise[3],t.emprise[2]]],{maxZoom:13,padding:[25,25]}));point.addTo(extraMarkers);}window.CIM317CoverageMarkers={groups:0,territoires:0,points:extraMarkers.getLayers().length};return;}
 let count=0,total=0;for(const [name,id,match] of byCity){const ts=nav.filter(t=>match(t.code));if(!ts.length)continue;const bounds=L.latLngBounds([]);for(const t of ts)bounds.extend([[t.emprise[1],t.emprise[0]],[t.emprise[3],t.emprise[2]]]);const r=info(id);const el=document.createElement('span');el.style.cssText='display:block;width:max-content;text-align:center;background:#fff;border:1px solid #aebed0;border-top:4px solid '+color(r.mediane)+';border-radius:8px;padding:4px 9px;font:700 12px/1.35 system-ui;color:#183a59;box-shadow:0 3px 10px #12354a38;white-space:nowrap';const label=document.createElement('span');label.textContent=name;el.append(label,document.createElement('br'));const price=document.createElement('strong');price.textContent=r.mediane==null?'Données insuffisantes':euros(r.mediane);el.append(price);const pin=L.marker(bounds.getCenter(),{icon:L.divIcon({className:'cim-national-coverage',html:el,iconSize:null,iconAnchor:[-5,10]}),keyboard:true}).bindTooltip(name+' · '+r.n+' ventes retenues · '+periodLabel());pin.on('click',()=>map.fitBounds(bounds,{padding:[35,35],maxZoom:12}));pin.addTo(nationalMarkers);count++;total+=ts.length;}window.CIM317CoverageMarkers={groups:count,territoires:total,points:0};}

 function priceVisibility(){if(window.CIMDeptPrices?.active()){irisChoice=null;window.CIMMunicipalPrices?.hide();const kind=window.CIMQuartierNational?.state()?.kind||scale.kind;if(layerPrix&&map.hasLayer(layerPrix))map.removeLayer(layerPrix);nationalMarkers?.clearLayers();extraMarkers?.clearLayers();compact.style.display='none';window.CIMDeptPrices.render(kind);window.CIM317PriceRender={zoom:map.getZoom(),legend:true,territorial:false,quartiers:false,iris:0,department:true,scale:window.CIMPriceScale.get()};return;}window.CIMDeptPrices?.hide();if(!layerPrix)return;useScale();const city=currentCity(),cityCode=city?.[1];if(window.CIMMunicipalPrices?.active(cityCode)){if(map.hasLayer(layerPrix))map.removeLayer(layerPrix);if(irisLayer&&map.hasLayer(irisLayer))map.removeLayer(irisLayer);nationalMarkers?.clearLayers();extraMarkers?.clearLayers();compact.style.display='none';irisChoice=null;window.CIMMunicipalPrices.render(cityCode,scale.kind,scale.requested);window.CIM317PriceRender={zoom:map.getZoom(),legend:true,territorial:false,quartiers:false,iris:0,municipal:true,scale:window.CIMPriceScale.get()};return;}window.CIMMunicipalPrices?.hide();if(irisLayer&&irisCode===cityCode&&!map.hasLayer(irisLayer))irisLayer.addTo(map);legend();compact.style.display='block';fitPriceLegend();const qp0=map.getPane('cimQuartierPrices');if(scale.extended){if(map.hasLayer(layerPrix))map.removeLayer(layerPrix);if(qp0)qp0.style.display='none';nationalMarkers?.clearLayers();extraMarkers?.clearLayers();irisLayer?.setStyle(irisStyle);window.CIM317PriceRender={zoom:map.getZoom(),legend:true,territorial:false,quartiers:false,iris:irisLayer?.getLayers().length||0,scale:window.CIMPriceScale.get()};window.dispatchEvent(new Event('cim:price-scale'));return;}if(!map.hasLayer(layerPrix))layerPrix.addTo(map);const z=map.getZoom(),local=z>=10&&!!window.CIMQuartiersLayer&&map.hasLayer(window.CIMQuartiersLayer);const qp=map.getPane('cimQuartierPrices');if(qp)qp.style.display=scale.fallback?'none':'';layerPrix.eachLayer(l=>{const code=String(l.feature.properties.code),skip=(scale.fallback&&code!==scale.scope)||(local&&!scale.fallback&&!!window.CIMQuartiersCodes?.has(code))||(irisLayer&&irisCode===code);l.setStyle({fillColor:color(info(code).mediane),fillOpacity:skip?0:(z<=10?.25:.40),opacity:skip?0:.85,weight:z<=7?1.15:.7});});window.CIMQuartierNational?.recolor();irisLayer?.setStyle(irisStyle);pane.classList.toggle('cim-price-fine',z>=13);syncNationalMarkers();window.CIM317PriceRender={zoom:z,legend:true,territorial:map.hasLayer(layerPrix),quartiers:local,iris:irisLayer?.getLayers().length||0,scale:window.CIMPriceScale.get()};window.dispatchEvent(new Event('cim:price-scale'));}
 const fetchPriceResource=url=>fetch(url).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()});
 Promise.all([...['cim-prix-residentiel.json?v=20261230-dvf-unifie1','MARCHES_DVF_2021_2026.json?v=20261230-dvf-unifie1','runtime/territoires-navigation.json?v=20261230-tourisme1','quartiers-marches.json?v=20261230-dvf-unifie1'].map(fetchPriceResource),...['quartiers-paris-marches.json?v=20261230-dvf-unifie1','quartiers-lyon-marches.json?v=20261230-dvf-unifie1'].map(url=>fetchPriceResource(url).catch(()=>null))]).then(([data,m,territoires,q,paris,lyon])=>{if(data.type!=='FeatureCollection'||data.features.length!==430||territoires.territoires.length!==430||new Set(data.features.map(f=>String(f.properties.code))).size!==430||q.features.length!==152)throw Error('Périmètre incomplet');market=m;nav=territoires.territoires;quarterFeatures=[...q.features,...(paris?.features?.length===80?paris.features:[]),...(lyon?.features?.length===36?lyon.features:[])];layerPrix=L.geoJSON(data,{pane:'cimTerritorialPrices',interactive:true,style:f=>({color:'#526173',weight:.8,fillColor:color(info(String(f.properties.code)).mediane),fillOpacity:.25}),onEachFeature:(f,l)=>{const p=f.properties;l.bindTooltip(()=>{const r=info(String(p.code));const n=document.createElement('div');n.textContent=publicName(String(p.code))+' · '+(r.mediane==null?(p.statut==='dvf_indisponible'?'DVF indisponibles':r.pending?'Prix semestriel en qualification':'Données insuffisantes ('+r.n+' ventes retenues)'):euros(r.mediane))+' · '+periodLabel();return n});l.on('click',()=>{if(map.getZoom()<10)map.fitBounds(l.getBounds(),{padding:[24,24],maxZoom:12});});}});window.CIM317PriceCoverage={edition:'DVF octobre 2026',territoires:data.features.length,avecPrix:data.features.filter(f=>info(String(f.properties.code)).mediane!=null).length,referentiel:nav.length};const h=document.getElementById('cim-home-coverage');if(h)h.textContent=nav.length+' territoires référencés · DVF octobre 2026 · couverture variable selon données';priceVisibility();}).catch(e=>{console.warn('Prix territoriaux indisponibles',e);if(window.CIMQuartiersLayer&&map.hasLayer(window.CIMQuartiersLayer)){legend();const n=document.createElement('small');n.textContent='Repère national de secours · données locales non chargées.';compact.append(n);compact.style.display='block';fitPriceLegend();}else compact.style.display='none';});
 function filterQuery(bounds,categories=active){
  const bbox="("+[
   bounds.getSouth(),bounds.getWest(),
   bounds.getNorth(),bounds.getEast()
  ].join(",")+")";
  const statements=[];
  for(const [label,id,tags] of CATEGORIES){
   if(!categories.has(id))continue;
   for(const tag of tags)statements.push("nwr"+tag+bbox+";");
  }
  return "[out:json][timeout:25];("+
   statements.join("")+");out center 1000;";
 }

 function describe(item){
  const tags=item.tags||{};
  return String(
   tags.name||tags["name:fr"]||
   tags.operator||
   tags.amenity||tags.leisure||
   tags.tourism||"Équipement identifié"
  );
 }

 function schedulePoi(){++version;poiAbort?.abort();clearTimeout(poiTimer);if(layerPoi){map.removeLayer(layerPoi);layerPoi=null;}if(!active.size){statusNode.textContent="Choisir une ou plusieurs catégories";return;}poiTimer=setTimeout(refreshPoi,140);}
 async function refreshPoi(){
  const token=++version;poiAbort?.abort();poiAbort=new AbortController();
  if(layerPoi){map.removeLayer(layerPoi);layerPoi=null;}
  if(!active.size){statusNode.textContent="Choisir une ou plusieurs catégories";return;}
  const b=map.getBounds();
  if(map.getZoom()<13||b.getEast()-b.getWest()>.13||b.getNorth()-b.getSouth()>.13){statusNode.textContent="Zoomer sur un quartier pour voir les équipements";return;}
  statusNode.textContent="Recherche des équipements…";
  const layer=L.layerGroup().addTo(map);layerPoi=layer;let official=null,nOfficial=0,nOSM=0;
  let categories=new Set(active),rplsStatus="",buildingStatus="";categories.delete("hlm");categories.delete("socialbat");
  const colors={public:'#1766a0',ecoles:'#8b5a1a',hopitaux:'#b74547',sante:'#0e8276',commerces:'#27803f',transports:'#4e657d',securite:'#394d72',culture:'#8855a3',sports:'#395c89',veterinaires:'#946719'};
  const showStatus=(suffix='')=>{if(token!==version)return;const results=[];if([...active].some(k=>k!=='hlm'&&k!=='socialbat'))results.push(official&&official.covered?nOfficial+' équipements BPE Insee '+(official.millesime||'')+(official.total>nOfficial?' (affichage limité, zoomez)':''):'BPE non disponible dans la zone');if(rplsStatus)results.push(rplsStatus);if(buildingStatus)results.push(buildingStatus);if(nOSM)results.push(nOSM+' compléments OpenStreetMap');statusNode.textContent=results.join(' · ')+suffix;};
  if(active.has('hlm')){try{if(!window.CIMRpls)throw Error('Module RPLS absent');const social=await window.CIMRpls.load([b.getWest(),b.getSouth(),b.getEast(),b.getNorth()]);if(token!==version)return;window.CIMRpls.add(L,map,layer,social.features);const known=social.features.filter(f=>f.properties.n!==null).length;rplsStatus=social.features.length?known+' zones RPLS (2025) · contours violets, nombre de logements, pas un taux'+(known<social.features.length?' · données manquantes gris pointillé':''):'Pas de zone RPLS couverte dans cette vue';}catch{if(token!==version)return;rplsStatus='Source RPLS indisponible';}showStatus();}
  if(active.has('socialbat')){try{if(!window.CIMSocialBuildings)throw Error('Module des bâtis absent');const result=await window.CIMSocialBuildings.load([b.getWest(),b.getSouth(),b.getEast(),b.getNorth()]);if(token!==version)return;window.CIMSocialBuildings.add(L,map,layer,result);buildingStatus=result.total?result.points.length+' bâtis repérés en '+result.edition+(result.total>result.points.length?' sur '+result.total+' dans la vue, zoomez':'')+' · © TempoGéo, ODbL 1.0':'Aucun bâti repéré dans cette vue · ne prouve pas une absence';}catch(e){if(token!==version)return;buildingStatus=String(e).includes('Zoomez')?'Zoomez pour voir les bâtis repérés':'Repérage des bâtis temporairement indisponible';}showStatus();}
  if(!categories.size)return;
  try{
   if(window.CIMBpe){official=await window.CIMBpe.load([b.getWest(),b.getSouth(),b.getEast(),b.getNorth()],categories);if(token!==version)return;
    for(const p of official.points){const c=colors[p.category]||'#1766a0',marker=L.circleMarker([p.lat,p.lon],{radius:5,color:'#fff',weight:1.5,fillColor:c,fillOpacity:.95});const tip=document.createElement('span');tip.textContent=(p.name?p.name+' · ':'') +p.label+' · Insee BPE '+(official.millesime||'');marker.bindTooltip(tip);marker.addTo(layer);nOfficial++;}
    if(official.covered){const complement=new Set(['sante','transports','securite','culture']);categories=new Set([...categories].filter(k=>!official.supported.has(k)||complement.has(k)));}
    showStatus(categories.size?' · autres sources en cours…':'');
   }
  }catch{if(token!==version)return;official=null;showStatus(' · BPE temporairement indisponible');}
  if(!categories.size)return;
  try{
   const response=await fetch("https://overpass-api.de/api/interpreter",{method:"POST",body:new URLSearchParams({data:filterQuery(b,categories)}),signal:poiAbort.signal,headers:{"Content-Type":"application/x-www-form-urlencoded"}});
   if(!response.ok)throw Error("Service OSM HTTP "+response.status);const data=await response.json();if(token!==version)return;
   for(const item of data.elements||[]){
    const lat=Number(item.lat??item.center?.lat),lon=Number(item.lon??item.center?.lon);if(!Number.isFinite(lat)||!Number.isFinite(lon))continue;
    const tags=item.tags||{},label=describe(item),name=String(tags.name||'').trim().toLowerCase();
    // Only deduplicate a nearby same-named facility; never merge different equipment.
    if(name&&official?.points?.some(p=>p.name.toLowerCase()===name&&Math.abs(p.lat-lat)<.00015&&Math.abs(p.lon-lon)<.0002))continue;
    const marker=L.circleMarker([lat,lon],{radius:5,color:'#fff',weight:1.5,fillColor:'#a78bfa',fillOpacity:.9});
    const tip=document.createElement('span');tip.textContent=label+' · source OpenStreetMap, à vérifier';marker.bindTooltip(tip);marker.addTo(layer);nOSM++;
   }
   showStatus((data.partial||data.elements?.length>=1000)?' · OSM résultat possiblement partiel':'');
  }catch(e){if(token===version)showStatus(' · Compléments OSM indisponibles');}
 }

 map.on("zoomend",()=>{
  priceVisibility();
  if(active.size)schedulePoi();
 });
 map.on("resize",priceVisibility);
 map.on("moveend",()=>{
  priceVisibility();
  if(active.size)schedulePoi();
 });
 priceVisibility();
}

window.addEventListener("cim:ready",init);
if(document.readyState==="loading")
 document.addEventListener("DOMContentLoaded",init,{once:true});
else init();
})();



