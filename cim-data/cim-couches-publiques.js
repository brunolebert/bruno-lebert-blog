(function(){
"use strict";
if(window.CIMContextLayersV2Ready)return;
window.CIMContextLayersV2Ready=true;


const CATEGORIES=[
 ["Logements sociaux · RPLS","hlm",[]],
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
const PALETTE=["#15966c","#65c044","#f0db35","#f39a35","#dc514d"],NATIONAL=[2000,3000,4000,5500];let scale={name:"France · repère national",limits:NATIONAL,n:0,relative:false,kind:"Appartement",period:"2026_S1"};
function color(p){if(p===null||!Number.isFinite(p)||p<=0)return "#9ca3af";let i=scale.limits.findIndex(x=>p<x);return PALETTE[i<0?4:i];}
function ranks(values){const a=values.filter(x=>Number.isFinite(x)&&x>0).sort((a,b)=>a-b);if(a.length<5||new Set(a).size<5)return null;return [.2,.4,.6,.8].map(q=>Math.ceil(a[Math.min(a.length-1,Math.floor(q*a.length))]));}
window.CIMPriceScale={color,get:()=>({...scale,limits:[...scale.limits]})};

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
  inputs.set(id,box);
  box.addEventListener("change",()=>{
   if(box.checked)active.add(id);
   else active.delete(id);
   schedulePoi();
  });
 }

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
 const info=(code,k=scale.kind,p=scale.period)=>market[code]?.[k]?.[p]||{n:0,mediane:null,pending:!market[code]};const periodLabel=()=>scale.period==='2026_S1'?'janv.–juin 2026':'2025';
 function currentCity(){if(map.getZoom()<10)return null;const p=map.getCenter();return byCity.find(([name,id,match])=>{const a=nav.filter(t=>match(t.code));if(!a.length)return false;const b=L.latLngBounds([]);for(const t of a){if(t.emprise?.length===4)b.extend([[t.emprise[1],t.emprise[0]],[t.emprise[3],t.emprise[2]]]);}return b.isValid()&&b.pad(.06).contains(p);})||null;}
 function useScale(){const prev=window.CIMQuartierNational?.state();const kind=prev?.kind||'Appartement',period=prev?.period||'2026_S1';const city=currentCity();let values=[],name='France · repère national';if(city){const [label,id,match]=city;const q=quarterFeatures.filter(f=>f.properties.commune===label);if(q.length&&(map.getZoom()>=13||['Bordeaux','Nantes'].includes(label))){values=q.map(f=>f.properties.marches?.[kind]?.[period]?.mediane);name=label+' · quartiers';}else{values=nav.filter(t=>match(t.code)).map(t=>info(t.code,kind,period).mediane);name=label+' · arrondissements';}}let limits=ranks(values);if(limits&&new Set(limits).size!==4)limits=null;scale={name:limits?name:'France · repère national',limits:limits||NATIONAL,n:values.filter(x=>Number.isFinite(x)&&x>0).length,relative:!!limits,kind,period};}
 function legend(){compact.replaceChildren();const title=document.createElement('strong');title.textContent='Prix au m² · '+scale.name;compact.append(title);const caption=document.createElement('div');caption.textContent=(scale.kind==='Appartement'?'Appartements':'Maisons')+' · '+periodLabel();caption.style.cssText='font-size:11px;color:#4d627c;margin:4px 0 6px';compact.append(caption);const a=scale.limits;const labels=['Moins de '+nf.format(a[0]),...a.slice(1).map((x,i)=>nf.format(a[i])+' à '+nf.format(x-1)),nf.format(a[3])+' et plus'];for(const [i,l] of labels.entries()){const row=document.createElement('div');row.style.cssText='display:flex;align-items:center;gap:6px;margin:3px 0';const sw=document.createElement('span');sw.style.cssText='width:11px;height:11px;border:1px solid #87949f;background:'+PALETTE[i];const t=document.createElement('span');t.textContent=l+(i===0?' · moins cher':i===4?' · plus cher':'');row.append(sw,t);compact.append(row);}const note=document.createElement('small');note.textContent=(scale.relative?'Classement relatif : '+scale.n+' zones avec prix. ':'Référence nationale fixe. ')+'≥30 ventes par zone ; gris = insuffisant.';note.style.display='block';compact.append(note);}
 map.getContainer().append(compact);window.addEventListener('cim:quartiers-ready',priceVisibility);
 function syncNationalMarkers(){if(!layerPrix)return;if(!nationalMarkers)nationalMarkers=L.layerGroup().addTo(map);nationalMarkers.clearLayers();if(!extraMarkers)extraMarkers=L.layerGroup().addTo(map);extraMarkers.clearLayers();const z=map.getZoom(), known=new Set(layerPrix.getLayers().map(l=>String(l.feature.properties.code)));
 if(z>=8){const bounds=map.getBounds();for(const t of nav){if(known.has(t.code)||!t.centre||!bounds.contains([t.centre.lat,t.centre.lon]))continue;const r=info(t.code);const point=L.circleMarker([t.centre.lat,t.centre.lon],{radius:5,weight:1,color:'#42617e',fillColor:color(r.mediane),fillOpacity:.85});point.bindTooltip(publicName(t.code)+' · '+(r.mediane==null?'Données insuffisantes ('+r.n+' ventes retenues)':euros(r.mediane))+' · point indicatif');point.on('click',()=>map.fitBounds([[t.emprise[1],t.emprise[0]],[t.emprise[3],t.emprise[2]]],{maxZoom:13,padding:[25,25]}));point.addTo(extraMarkers);}window.CIM317CoverageMarkers={groups:0,territoires:0,points:extraMarkers.getLayers().length};return;}
 let count=0,total=0;for(const [name,id,match] of byCity){const ts=nav.filter(t=>match(t.code));if(!ts.length)continue;const bounds=L.latLngBounds([]);for(const t of ts)bounds.extend([[t.emprise[1],t.emprise[0]],[t.emprise[3],t.emprise[2]]]);const r=info(id);const el=document.createElement('span');el.style.cssText='display:block;width:max-content;text-align:center;background:#fff;border:1px solid #aebed0;border-top:4px solid '+color(r.mediane)+';border-radius:8px;padding:4px 9px;font:700 12px/1.35 system-ui;color:#183a59;box-shadow:0 3px 10px #12354a38;white-space:nowrap';const label=document.createElement('span');label.textContent=name;el.append(label,document.createElement('br'));const price=document.createElement('strong');price.textContent=r.mediane==null?'Données insuffisantes':euros(r.mediane);el.append(price);const pin=L.marker(bounds.getCenter(),{icon:L.divIcon({className:'cim-national-coverage',html:el,iconSize:null,iconAnchor:[-5,10]}),keyboard:true}).bindTooltip(name+' · '+r.n+' ventes retenues · '+periodLabel());pin.on('click',()=>map.fitBounds(bounds,{padding:[35,35],maxZoom:12}));pin.addTo(nationalMarkers);count++;total+=ts.length;}window.CIM317CoverageMarkers={groups:count,territoires:total,points:0};}
 function priceVisibility(){if(!layerPrix)return;useScale();legend();compact.style.display='block';if(!map.hasLayer(layerPrix))layerPrix.addTo(map);const z=map.getZoom(),local=z>=13&&!!window.CIMQuartiersLayer&&map.hasLayer(window.CIMQuartiersLayer);layerPrix.eachLayer(l=>{const code=String(l.feature.properties.code),skip=local&&!!window.CIMQuartiersCodes?.has(code);l.setStyle({fillColor:color(info(code).mediane),fillOpacity:skip?0:(z<=10?.25:.40),opacity:skip?0:.85,weight:z<=7?1.15:.7});});window.CIMQuartierNational?.recolor();pane.classList.toggle('cim-price-fine',z>=13);syncNationalMarkers();window.CIM317PriceRender={zoom:z,legend:true,territorial:map.hasLayer(layerPrix),quartiers:local,scale:window.CIMPriceScale.get()};window.dispatchEvent(new Event('cim:price-scale'));}
 const fetchPriceResource=url=>fetch(url).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()});
 Promise.all([...['cim-prix-residentiel.json?v=20261230-dvf-unifie1','MARCHES_DVF_2021_2026.json?v=20261230-dvf-unifie1','runtime/territoires-navigation.json?v=20261230-tourisme1','quartiers-marches.json?v=20261230-dvf-unifie1'].map(fetchPriceResource),...['quartiers-paris-marches.json?v=20261230-dvf-unifie1','quartiers-lyon-marches.json?v=20261230-dvf-unifie1'].map(url=>fetchPriceResource(url).catch(()=>null))]).then(([data,m,territoires,q,paris,lyon])=>{if(data.type!=='FeatureCollection'||data.features.length!==430||territoires.territoires.length!==430||new Set(data.features.map(f=>String(f.properties.code))).size!==430||q.features.length!==152)throw Error('Périmètre incomplet');market=m;nav=territoires.territoires;quarterFeatures=[...q.features,...(paris?.features?.length===80?paris.features:[]),...(lyon?.features?.length===36?lyon.features:[])];layerPrix=L.geoJSON(data,{pane:'cimTerritorialPrices',interactive:true,style:f=>({color:'#526173',weight:.8,fillColor:color(info(String(f.properties.code)).mediane),fillOpacity:.25}),onEachFeature:(f,l)=>{const p=f.properties;l.bindTooltip(()=>{const r=info(String(p.code));const n=document.createElement('div');n.textContent=publicName(String(p.code))+' · '+(r.mediane==null?(p.statut==='dvf_indisponible'?'DVF indisponibles':r.pending?'Prix semestriel en qualification':'Données insuffisantes ('+r.n+' ventes retenues)'):euros(r.mediane))+' · '+periodLabel();return n});l.on('click',()=>{if(map.getZoom()<10)map.fitBounds(l.getBounds(),{padding:[24,24],maxZoom:12});});}});window.CIM317PriceCoverage={edition:'DVF octobre 2026',territoires:data.features.length,avecPrix:data.features.filter(f=>info(String(f.properties.code)).mediane!=null).length,referentiel:nav.length};const h=document.getElementById('cim-home-coverage');if(h)h.textContent=nav.length+' territoires référencés · DVF octobre 2026 · couverture variable selon données';priceVisibility();}).catch(e=>{console.warn('Prix territoriaux indisponibles',e);compact.style.display='none';});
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
  let categories=new Set(active),rplsStatus="";categories.delete("hlm");
  const colors={public:'#1766a0',ecoles:'#8b5a1a',hopitaux:'#b74547',sante:'#0e8276',commerces:'#27803f',transports:'#4e657d',securite:'#394d72',culture:'#8855a3',sports:'#395c89',veterinaires:'#946719'};
  const showStatus=(suffix='')=>{if(token!==version)return;const bpe=official&&official.covered?nOfficial+' équipements BPE Insee 2025'+(official.total>nOfficial?' (affichage limité, zoomez)':''):'BPE non disponible dans la zone';statusNode.textContent=(categories.size||[...active].some(k=>k!=="hlm")?bpe:'')+(rplsStatus?((active.size>1?' · ':'')+rplsStatus):'')+(nOSM?' · '+nOSM+' compléments OpenStreetMap':'')+suffix;};
  if(active.has('hlm')){try{if(!window.CIMRpls)throw Error('Module RPLS absent');const social=await window.CIMRpls.load([b.getWest(),b.getSouth(),b.getEast(),b.getNorth()]);if(token!==version)return;window.CIMRpls.add(L,map,layer,social.features);const known=social.features.filter(f=>f.properties.n!==null).length;rplsStatus=social.features.length?known+' zones RPLS (2025) · contours violets, nombre de logements, pas un taux'+(known<social.features.length?' · données manquantes gris pointillé':''):'Pas de zone RPLS couverte dans cette vue';}catch{if(token!==version)return;rplsStatus='Source RPLS indisponible';}showStatus();}if(!categories.size)return;
  try{
   if(window.CIMBpe){official=await window.CIMBpe.load([b.getWest(),b.getSouth(),b.getEast(),b.getNorth()],categories);if(token!==version)return;
    for(const p of official.points){const c=colors[p.category]||'#1766a0',marker=L.circleMarker([p.lat,p.lon],{radius:5,color:'#fff',weight:1.5,fillColor:c,fillOpacity:.95});const tip=document.createElement('span');tip.textContent=(p.name?p.name+' · ':'')+p.label+' · Insee BPE 2025';marker.bindTooltip(tip);marker.addTo(layer);nOfficial++;}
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