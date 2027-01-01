
(function(){
"use strict";
const root="runtime/";
const input=document.getElementById("search");
const suggestions=document.getElementById("suggestions");
const button=document.getElementById("searchButton");
if(!input||!suggestions||!button)return;

const normal=s=>String(s||"").normalize("NFD")
 .replace(/[\u0300-\u036f]/g,"").toLowerCase()
 .replace(/[-’']/g," ").replace(/\s+/g," ").trim();

function readTerritoryIndex(name,optional=false){
 return CIM317Fetch(root+name+(name==="territory-index.json"?"?v=20261231-ban13-counts1":name==="territory-index-extra.json"?"?v=20261230-ban":name.endsWith(".json.gz")?"?v=20261231-pci92-1":"")).then(async r=>{
  if(optional&&r.status===404)return null;
  if(!r.ok)throw Error("Index territorial HTTP "+r.status);
  if(!name.endsWith(".json.gz"))return r.json();
  const bytes=new Uint8Array(await r.arrayBuffer());
  return window.CIMGzip.json(bytes);
 });
}
const indexPromise=Promise.all([
 readTerritoryIndex("territory-index.json"),
 readTerritoryIndex("territory-index-extra.json",true),
 readTerritoryIndex("territory-index-national.json.gz",true)
]).then(parts=>parts.filter(Boolean).flatMap(j=>{
 if(!Array.isArray(j.fields)||!Array.isArray(j.rows))
   throw Error("Schéma territorial invalide");
 const f=Object.fromEntries(j.fields.map((x,i)=>[x,i]));
 for(const k of ["code","commune","voie"])
   if(f[k]===undefined)throw Error("Champ manquant : "+k);
 return j.rows.map(r=>({
   code:String(r[f.code]),commune:String(r[f.commune]),
   slug:String(r[f.voie]),
   hay:normal(String(r[f.voie])+" "+String(r[f.commune])),
   voie:normal(r[f.voie])
 }));
})).then(rows=>[...new Map(rows.map(r=>[r.code+"|"+r.slug,r])).values()]);
const territoryDataPromise=CIM317Fetch(
 root+"territoires-navigation.json?v=20261231-pci92-1"
).then(r=>{
 if(!r.ok)throw Error("Referentiel territorial HTTP "+r.status);
 return r.json();
}).catch(()=>null);
const territoryPromise=territoryDataPromise.then(j=>j?window.CIMTerritorySearch.createIndex(j):null).catch(()=>null);

const postalIndexPromise=CIM317Fetch(root+"index-codes-postaux.json?v=20261231-ban33-1")
 .then(response=>{
  if(!response.ok)throw Error("Index postal indisponible");
  return response.json();
 });
const banCache=new Map(),bundleCache=new Map();
const bundleCatalog=CIM317Fetch(root+"ban-bundles/catalog.json?v=20261231-ban-final54-links1").then(r=>{if(!r.ok)throw Error("Catalogue BAN");return r.json();}).catch(()=>({territoires:{}}));
async function getBundle(code){
 const catalog=await bundleCatalog,meta=catalog.territoires?.[code];if(!meta)return null;
 const key=meta.file||code+".json.gz";
 if(!bundleCache.has(key)){
  bundleCache.set(key,CIM317Fetch(root+"ban-bundles/"+key+"?v=20261231-ban-final54-links1").then(async r=>{
   if(!r.ok)throw Error("Dossier BAN HTTP "+r.status);
   const b=new Uint8Array(await r.arrayBuffer());
   const j=await window.CIMGzip.json(b);
   if(!Array.isArray(j.fields)||!["cim-ban-bundle-1","cim-ban-group-1"].includes(j.schema))throw Error("Dossier BAN invalide");return j;
  }).catch(e=>{bundleCache.delete(key);throw e;}));
  while(bundleCache.size>4)bundleCache.delete(bundleCache.keys().next().value);
 }
 const j=await bundleCache.get(key),b=j.schema==="cim-ban-group-1"?{...j.bundles?.[code],fields:j.fields}:j;
 if(b.code!==code||!b.streets||!b.byParcel)throw Error("Territoire BAN invalide");return b;
}
window.CIMBanBundle={
 async meta(code){return (await bundleCatalog).territoires?.[code]||null;},
 async addressesForParcel(code,idu){
  const b=await getBundle(code);if(!b)return window.CIMBanParcelReference?await window.CIMBanParcelReference.addressesForParcel(code,idu):[];
  return (b.byParcel[idu]||[]).map(([sl,i])=>b.streets[sl]?.[i]).filter(Boolean).map(r=>r.slice(0,5));
 },
 async labelsForIds(code,ids){
  const b=await getBundle(code);if(!b)return [];
  const wanted=new Set(ids),out=new Map();
  for(const rows of Object.values(b.streets))for(const r of rows){
   if(wanted.has(r[0]))out.set(r[0],{id:r[0],label:r.slice(1,5).join(' ')});
   if(out.size===wanted.size)return [...out.values()];
  }
  return [...out.values()];
 },
 async spatialCandidates(code,parcel){
  const b=await getBundle(code);if(!b||!parcel?.geometry||!parcel?.bbox)return {inside:[],nearby:[]};
  const ix=Object.fromEntries(b.fields.map((k,i)=>[k,i])),lonIdx=ix.lon,latIdx=ix.lat;if(lonIdx==null||latIdx==null)return {inside:[],nearby:[]};
  const g=parcel.geometry,polys=g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[];if(!polys.length)return {inside:[],nearby:[]};
  const [x0,y0,x1,y1]=parcel.bbox,ys=111320,xs=ys*Math.cos((y0+y1)/2*Math.PI/180),margin=25;
  const ring=(x,y,r)=>{let inside=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],z=r[j];if((a[1]>y)!==(z[1]>y)&&x<(z[0]-a[0])*(y-a[1])/(z[1]-a[1])+a[0])inside=!inside;}return inside;};
  const dist=(x,y,a,z)=>{const ax=(a[0]-x)*xs,ay=(a[1]-y)*ys,bx=(z[0]-x)*xs,by=(z[1]-y)*ys,dx=bx-ax,dy=by-ay,d=dx*dx+dy*dy,t=d?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/d)):0;return Math.hypot(ax+t*dx,ay+t*dy);};
  const inside=[],nearby=[],seen=new Set();for(const rows of Object.values(b.streets))for(const r of rows){const x=Number(r[lonIdx]),y=Number(r[latIdx]);if(!Number.isFinite(x)||!Number.isFinite(y)||x<x0-margin/xs||x>x1+margin/xs||y<y0-margin/ys||y>y1+margin/ys)continue;
   const label=r.slice(1,5).join(' ');if(!label||seen.has(label))continue;
   const hit=polys.some(p=>ring(x,y,p[0])&&!p.slice(1).some(h=>ring(x,y,h)));
   if(hit){inside.push({label,metres:0});seen.add(label);continue;}
   let d=Infinity;for(const p of polys)for(const r of p)for(let i=1;i<r.length;i++)d=Math.min(d,dist(x,y,r[i-1],r[i]));if(d<=margin){nearby.push({label,metres:Math.ceil(d)});seen.add(label);}
  }return {inside:inside.sort((a,b)=>a.label.localeCompare(b.label,'fr')),nearby:nearby.sort((a,b)=>a.metres-b.metres).slice(0,3)};
 }
};
let serial=0,activeStreet=null,selectedMarker=null,liveSearchAbort=null;
function cancelLiveSearch(){if(liveSearchAbort)liveSearchAbort.abort();liveSearchAbort=null;}
let initialized=false;

function streetLabel(s){
 return s.slug.replace(/-/g," ")+" · "+s.commune;
}
async function loadStreet(s){
 const bundle=await getBundle(s.code);
 if(bundle){const rows=bundle.streets[s.slug];if(!Array.isArray(rows))throw Error("Voie BAN absente du dossier");return rows.map(r=>Object.fromEntries(bundle.fields.map((k,i)=>[k,r[i]])));}
 const key=s.code+"/"+s.slug;
 if(!banCache.has(key)){
  banCache.set(key,CIM317Fetch(root+"ban/"+key+".json").then(r=>{
   if(!r.ok)throw Error("Fichier BAN HTTP "+r.status+" : "+key);
   return r.json();
  }).then(j=>{
   if(!Array.isArray(j.fields)||!Array.isArray(j.rows))
    throw Error("Schéma BAN invalide");
   const f=Object.fromEntries(j.fields.map((x,i)=>[x,i]));
   return j.rows.map(r=>Object.fromEntries(
     Object.entries(f).map(([k,i])=>[k,r[i]])
   ));
  }).catch(e=>{banCache.delete(key);throw e}));
 }
 return banCache.get(key);
}
function clear(){
 suggestions.replaceChildren();
 suggestions.style.display="none";
}
function option(label,subtitle,action){
 const el=document.createElement("button");
 el.type="button";el.className="suggestion";
 const strong=document.createElement("strong");
 strong.textContent=label;
 const small=document.createElement("small");
 small.textContent=subtitle;
 el.append(strong,small);
 el.addEventListener("click",action);
 suggestions.append(el);
 suggestions.style.display="block";
 return el;
}
function message(s){
 clear();const b=option(s,"",()=>{});b.dataset.cimSearchMessage="";b.disabled=true;
}
function liveOption(query,token){
 if(!window.CIMBanLive?.parts(query)||token!==serial||suggestions.querySelector("[data-cim-ign-action]"))return;
 const label="Rechercher dans toute la France (IGN)";
 const b=option(label,"Votre recherche sera transmise au service officiel BAN de l’IGN.",()=>searchNational(query,token));b.dataset.cimIgnAction="";
}
async function searchNational(query,token){
 if(token!==serial||input.value.trim()!==query.trim()||!window.CIMBanLive)return;
 if(!window.AbortController){message('Recherche en ligne non prise en charge par cet appareil.');return;}
 cancelLiveSearch();const t=++serial,controller=new AbortController();liveSearchAbort=controller;const timer=setTimeout(()=>controller.abort(),15000);
 message("Recherche dans la Base Adresse Nationale…");
 try{
  const results=await window.CIMBanLive.search(query,controller.signal);
  if(t!==serial)return;clear();
  if(!results.length){message("Aucun résultat suffisamment précis. Ajoutez le code postal ou le numéro.");return;}
  for(const r of results){
   const label=r.type==="municipality"?r.commune+" · "+r.postcode:r.label;
   let hint=r.type==="municipality"?"Commune · IGN":r.type==="street"?(r.streetOnly?"Numéro non trouvé · localiser la voie (pas le logement)":"Voie · précisez le numéro"):"Adresse BAN · parcelle à confirmer";
   if(r.uncertain)hint+=" · Correspondance indicative, à vérifier";
   const b=option(label,hint,()=>selectNational(r,t));b.dataset.cimIgnChoice="";
  }
 }catch(e){if(t===serial){message("Recherche IGN momentanément indisponible.");liveOption(query,t);}}
 finally{clearTimeout(timer);if(liveSearchAbort===controller)liveSearchAbort=null;}
}
async function selectNational(r,token){
 if(token!==serial)return;
 if(r.type==="housenumber"){
  displayAddress({numero:r.number,nom_voie:r.street,code_postal:r.postcode,nom_commune:r.commune,lon:r.lon,lat:r.lat,id_source_ban:r.id,cad_parcelles:"",liveBan:true},{code:r.code,commune:r.commune,slug:r.street});return;
 }
 if(r.type==="street"&&!r.streetOnly){
  ++serial;cancelLiveSearch();input.value=r.street+" "+r.postcode+" "+r.commune;message("Précisez le numéro de rue, puis relancez la recherche.");return;
 }
 if(r.type!=="municipality"&&!r.streetOnly)return;
 cancelLiveSearch();const t=++serial,controller=new AbortController();liveSearchAbort=controller;const timer=setTimeout(()=>controller.abort(),12000);
 message("Localisation de la commune…");
 try{
  const local=(await territoryDataPromise)?.territoires?.find(x=>String(x.code)===r.code);
  if(t!==serial)return;
  const item=local||await window.CIMBanLive.commune(r.code,controller.signal);if(t!==serial)return;
  displayTerritory(item);
  if(r.streetOnly){
   const b=item.emprise;if(!Array.isArray(b)||r.lon<b[0]||r.lon>b[2]||r.lat<b[1]||r.lat>b[3]){message("Point de voie non confirmé dans la commune.");return;}
   input.value=r.street+" "+r.commune;
   const title=document.getElementById("detailTitle"),sub=document.getElementById("detailSubtitle");if(title)title.textContent=r.street+" · "+r.commune;if(sub)sub.textContent=r.localStreet?"Numéro non retrouvé dans les adresses locales · position approximative de la voie":"Numéro non référencé par l’IGN · position approximative de la voie";
   const dossier=document.getElementById("cimTerritoryDossier");if(dossier){const note=document.createElement("p");note.textContent=r.localStreet?"Repère indicatif calculé à partir des adresses connues de cette voie, pas sur le numéro recherché. Sélectionnez le contour cadastral souhaité.":"La carte est centrée sur la voie, pas sur un numéro ni un logement. Sélectionnez vous-même le contour cadastral du bien.";note.className="cim-street-fallback-note";dossier.prepend(note);const view=window.CIMMap,epoch=serial;view?.invalidateSize({pan:true,debounceMoveend:true});view?.setView([r.lat,r.lon],17,{animate:false});requestAnimationFrame(()=>requestAnimationFrame(()=>{if(serial!==epoch||window.CIMExternalAddress!==null||window.CIMSelectedTerritory?.code!==r.code||!note.isConnected)return;view?.invalidateSize({pan:true,debounceMoveend:true});view?.setView([r.lat,r.lon],17,{animate:false});note.dataset.cimStreetReady="true";}));}
  }
 }catch(e){if(t===serial){message("Emprise officielle de cette commune indisponible.");liveOption(input.value,t);}}
 finally{clearTimeout(timer);if(liveSearchAbort===controller)liveSearchAbort=null;}
}
function matches(q,all,contextCode){
 const terms=normal(q).replace(/^\d+[a-z]?\s*/,"").replace(/\b\d{5}\b/g,"").replace(/[,;]/g," ").split(" ").filter(Boolean);
 if(!terms.length)return [];
 const significant=terms.filter(t=>!['de','du','des','d','la','le','les','l'].includes(t));
 const strict=x=>terms.every(t=>x.hay.includes(t));const broad=x=>significant.length>=2&&significant.every(t=>x.hay.includes(t));
 const query=terms.join(' ');const explicit=x=>query.endsWith(' '+normal(x.commune))&&normal(x.commune).length>=4;
 const rows=all.filter(x=>strict(x)||broad(x));return rows.sort((a,b)=>{
  const rank=x=>[(x.code===contextCode?0:1),explicit(x)?0:1,strict(x)?0:1,x.voie.startsWith(terms[0])?0:1];const ar=rank(a),br=rank(b);for(let i=0;i<ar.length;i++)if(ar[i]!==br[i])return ar[i]-br[i];return a.commune.localeCompare(b.commune,'fr')||a.voie.localeCompare(b.voie,'fr');
 }).slice(0,12);
}
function localContext(nav){const explicit=String(window.CIMExternalAddress?.code||window.CIMSelectedTerritory?.code||'');if(explicit)return explicit;const map=window.CIMMap;if(!map||map.getZoom()<12)return '';const c=map.getCenter();return (nav?.territoires||[]).filter(t=>Array.isArray(t.emprise)&&c.lng>=t.emprise[0]&&c.lng<=t.emprise[2]&&c.lat>=t.emprise[1]&&c.lat<=t.emprise[3]).sort((a,b)=>Math.hypot((a.centre?.lat??c.lat)-c.lat,(a.centre?.lon??c.lng)-c.lng)-Math.hypot((b.centre?.lat??c.lat)-c.lat,(b.centre?.lon??c.lng)-c.lng))[0]?.code||'';}
function localStreetOption(s,addresses,token){const points=addresses.filter(a=>a.lon!=null&&a.lat!=null&&Number.isFinite(Number(a.lon))&&Number.isFinite(Number(a.lat)));if(!points.length)return;const median=(k)=>{const a=points.map(v=>Number(v[k])).sort((x,y)=>x-y);return a[Math.floor(a.length/2)];};const lon=median('lon'),lat=median('lat'),near=[...points].sort((a,b)=>Math.hypot(Number(a.lon)-lon,Number(a.lat)-lat)-Math.hypot(Number(b.lon)-lon,Number(b.lat)-lat))[0];const street=String(near.nom_voie||s.slug);option('Localiser '+street+' · '+s.commune,'Numéro exact non retrouvé · repère approximatif de la voie',()=>selectNational({type:'street',streetOnly:true,localStreet:true,code:s.code,commune:s.commune,street,lon:Number(near.lon),lat:Number(near.lat)},token));}
function actualNumber(q){
 const m=normal(q).match(/^(\d+[a-z]?)\s+/);
 return m?m[1]:null;
}
function addressLabel(a){
 return String(a.numero||"")+" "+String(a.nom_voie||"")+
   ", "+String(a.code_postal||"")+" "+String(a.nom_commune||"");
}
function leaveTerritory(){
 document.body.classList.remove("cim-territory-mode");
 document.getElementById("cimTerritoryDossier")?.remove();
 window.CIMSelectedTerritory=null;
}

let marketDataPromise=null;
function showMarket(parent,code){
 const box=document.createElement("section");box.className="cim-territory-market";
 box.style.cssText="border:1px solid #d5e0e9;border-radius:9px;padding:10px;margin:6px 0 12px;background:#f8fafc";
 const heading=document.createElement("strong");heading.textContent="Prix des ventes réalisées · janvier–juin 2026";box.append(heading);
 const result=document.createElement("div");result.textContent="Chargement des données…";box.append(result);parent.insertBefore(box,parent.firstChild);
 const nf=new Intl.NumberFormat("fr-FR",{maximumFractionDigits:0});
 function display(data,period,where){for(const kind of ["Appartement","Maison"]){const d=data?.[kind]?.[period];const p=document.createElement("p");p.style.margin="5px 0";p.textContent=kind+" : "+(!d?"aucune vente retenue":d.mediane===null?"échantillon insuffisant ("+nf.format(d.n)+" ventes)":nf.format(d.mediane)+" €/m² · "+nf.format(d.n)+" ventes retenues");where.append(p);}}
 if(!marketDataPromise)marketDataPromise=fetch("MARCHES_DVF_2021_2026.json?v=20261230-dvf-unifie1").then(r=>{if(!r.ok)throw Error("HTTP "+r.status);return r.json();}).catch(e=>{marketDataPromise=null;throw e;});
 marketDataPromise.then(m=>{if(!box.isConnected)return;result.replaceChildren();if(!m[code]){result.textContent="Statistiques résidentielles non disponibles dans le référentiel pour ce territoire.";return;}
 display(m[code],"2026_S1",result);const d=document.createElement("details"),s=document.createElement("summary");s.textContent="Repères 2025 et méthode";d.append(s);display(m[code],"2025",d);const n=document.createElement("small");n.textContent="Traitement CIM Data des DVF géolocalisées, édition octobre 2026. Mutations à signature locale unique, seuil 30, types distincts. Un repère territorial ne constitue pas l’estimation d’un logement.";d.append(n);result.append(d);}).catch(()=>{if(box.isConnected)result.textContent="Données statistiques temporairement indisponibles.";});
}

function displayCityGroup(name,items){
 cancelLiveSearch();
 const map=window.CIMMap;if(!map||!items.length)return;
 window.dispatchEvent(new CustomEvent("cim:reset-selection"));
 ++serial;clear();leaveTerritory();input.value=name;
 const valid=items.filter(t=>Array.isArray(t.emprise)&&t.emprise.length===4&&t.emprise.every(Number.isFinite));
 if(valid.length!==items.length){message("Emprise de la ville incomplète ; choisissez un arrondissement");return;}
 const box=valid.reduce((b,t)=>[Math.min(b[0],t.emprise[0]),Math.min(b[1],t.emprise[1]),Math.max(b[2],t.emprise[2]),Math.max(b[3],t.emprise[3])],[Infinity,Infinity,-Infinity,-Infinity]);
 map.fitBounds([[box[1],box[0]],[box[3],box[2]]],{padding:[30,30],maxZoom:13,animate:false});
 document.body.classList.add("cim-territory-mode");
 document.getElementById("detailTitle").textContent=name+" · tous les arrondissements";
 document.getElementById("detailSubtitle").textContent=items.length+" arrondissements couverts dans le référentiel";
 const dossier=document.createElement("section");dossier.id="cimTerritoryDossier";dossier.style.cssText="padding:13px;font:13px/1.6 system-ui";
 const cityCodes={Marseille:'13055',Paris:'75056',Lyon:'69123'};if(cityCodes[name]){const cityCode=cityCodes[name];showMarket(dossier,cityCode);const stillCurrent=()=>dossier.isConnected&&document.getElementById('cimTerritoryDossier')===dossier;window.CIMHistoriqueMarche?.mountSeries(dossier,cityCode,stillCurrent);window.CIMFibreCommune?.mount(dossier,cityCode,stillCurrent);window.CIMRplsCommune?.mount(dossier,cityCode,stillCurrent);window.CIMEcln?.mount(dossier,cityCode,stillCurrent);window.CIMHabitat?.mount(dossier,cityCode,stillCurrent);window.CIMPermis?.mount(dossier,cityCode,stillCurrent);window.CIMShareLink?.mount(dossier,{kind:'territory',code:cityCode},stillCurrent);}const note=document.createElement("p");note.textContent="Sélectionnez un arrondissement pour voir son dossier. Les prix de la ville regroupent les ventes réelles, pas les moyennes des arrondissements.";dossier.append(note);
 for(const t of items){const b=document.createElement("button");b.type="button";b.className="suggestion";b.textContent=t.commune;b.addEventListener("click",()=>displayTerritory(t));dossier.append(b);}
 document.querySelector(".right")?.append(dossier);window.CIM328Volets?.show("right",true);
}
function displayTerritory(t){
 cancelLiveSearch();document.getElementById("cimAlpillesDossier")?.remove();
 const map=window.CIMMap;
 if(!map)return;
 ++serial;
 clear();
 leaveTerritory();
 input.value=t.commune;

 if(selectedMarker){
   map.removeLayer(selectedMarker);
   selectedMarker=null;
 }

 window.CIMExternalAddress=null;
 window.CIMSelectedTerritory=t;

 document.body.classList.remove("cim-universal-mode");
 document.body.classList.add("cim-territory-mode");

 window.dispatchEvent(new CustomEvent(
   "cim:territory-selected",
   {detail:{territory:t}}
 ));

 const b=t.emprise;
 map.fitBounds(
   [[b[1],b[0]],[b[3],b[2]]],
   {padding:[30,30],maxZoom:14,animate:false}
 );

 const title=document.getElementById("detailTitle");
 const subtitle=document.getElementById("detailSubtitle");

 if(title)title.textContent=t.commune;
 if(subtitle)subtitle.textContent=t.external?"Commune localisée par la source officielle · données locales variables":"Vue territoriale";

 const dossier=document.createElement("section");
 dossier.id="cimTerritoryDossier";
 dossier.style.cssText="padding:13px;font:13px/1.6 system-ui";

 const note=document.createElement("p");note.textContent="Pour consulter les ventes comparables, recherchez une adresse.";dossier.append(note);
 const refs=document.createElement("details");const head=document.createElement("summary");head.textContent="Détails techniques du territoire";refs.append(head);
 for(const [label,value] of [["Territoire",t.commune],["Code INSEE",t.code],["Voies indexées",String(t.voies)],["Adresses BAN",String(t.adresses)]]){
   const p=document.createElement("p"),strong=document.createElement("strong");strong.textContent=label+" : ";p.append(strong,document.createTextNode(value));refs.append(p);
 }
 dossier.append(refs);

 document.querySelector(".right")?.append(dossier);showMarket(dossier,t.code);
}

function referenceKind(a,code){const refs=String(a?.cad_parcelles||'').split('|').filter(Boolean);if(!refs.length)return 'none';return refs.every(id=>/^[A-Z0-9]{14}$/.test(id)&&id.startsWith(code))?'declared':'historical';}
function referenceLabel(a,code){const k=referenceKind(a,code);return k==='declared'?'Parcelle référencée':k==='historical'?'Référence historique à vérifier':'Point BAN sans référence cadastrale';}
function displayAddress(a,s){
 ++serial;cancelLiveSearch();document.getElementById("cimAlpillesDossier")?.remove();
 const map=window.CIMMap;
 if(!map){message("Carte non initialisée");return;}
 const lat=Number(a.lat),lon=Number(a.lon);
 if(!Number.isFinite(lat)||!Number.isFinite(lon)){
   message("Coordonnées de l'adresse indisponibles");return;
 }
 leaveTerritory();
 clear();
 input.value=addressLabel(a);
 const id="universal:"+s.code+":"+s.slug+":"+String(a.numero)+":"+String(a.id_source_ban||a.id_ban_adresse||[lat,lon].join(","));
 const external={
   key:id,latitude:lat,longitude:lon,label:addressLabel(a),
   code:s.code,commune:s.commune,numero:String(a.numero||""),voie:String(a.nom_voie||""),slug:String(s.slug||""),postcode:String(a.code_postal||""),
   parcelles:String(a.cad_parcelles||""),banId:String(a.id_source_ban||a.id_ban_adresse||""),liveBan:!!a.liveBan
 };
 window.CIMExternalAddress=external;
 document.body.classList.add("cim-universal-mode");
 if(selectedMarker)map.removeLayer(selectedMarker);
 selectedMarker=L.circleMarker([lat,lon],{
   radius:9,color:"#fff",weight:3,
   fillColor:"#0A3A8F",fillOpacity:1
 }).addTo(map);
 map.stop();map.setView([lat,lon],17,{animate:false});const epoch=serial;requestAnimationFrame(()=>requestAnimationFrame(()=>{if(serial!==epoch||window.CIMExternalAddress?.key!==id)return;map.invalidateSize({pan:true,debounceMoveend:true});map.setView([lat,lon],17,{animate:false});}));

 const title=document.getElementById("detailTitle");
 const subtitle=document.getElementById("detailSubtitle");
 if(title)title.textContent=external.label;
 if(subtitle)subtitle.textContent=
  s.commune+(a.liveBan?" · adresse BAN en ligne, parcelle à confirmer":" · adresse de référence");

 let dossier=document.getElementById("cimUniversalDossier");
 if(!dossier){
   dossier=document.createElement("section");
   dossier.id="cimUniversalDossier";
   dossier.style.cssText="padding:13px;font:12px/1.55 system-ui";
   document.querySelector(".right")?.append(dossier);
 }
 dossier.replaceChildren();
 const refs=document.createElement("details"),summary=document.createElement("summary");summary.textContent="Références détaillées de l’adresse";refs.append(summary);dossier.append(refs);
 function line(label,value){
   const p=document.createElement("p"),b=document.createElement("strong");b.textContent=label+" : ";p.append(b,document.createTextNode(value));refs.append(p);
 }
 line("Adresse",external.label);line("Commune",s.commune);
 line(referenceKind(a,s.code)==='historical'?"Référence cadastrale historique (à vérifier)":"Références cadastrales",external.parcelles||"Référence cadastrale non établie");
 window.CIMBanPlus?.mountAddress(dossier,external,()=>window.CIMExternalAddress?.key===id&&dossier.isConnected);

 window.dispatchEvent(new CustomEvent("cim:address-selected",{
   detail:{key:id,external:true,address:external}
 }));
}
async function renderStreet(s,number,token){
 try{
  const addresses=await loadStreet(s);
  if(token!==serial)return;
  clear();
  const filtered=addresses.filter(a=>
    !number||normal(a.numero).startsWith(number)
  ).sort((a,b)=>
    String(a.numero).localeCompare(String(b.numero),"fr",{numeric:true})
  );
  if(!filtered.length){
   localStreetOption(s,addresses,token);if(!suggestions.children.length)message("Aucun numéro correspondant dans cette voie.");liveOption(input.value.trim(),token);
   return;
  }
  for(const a of filtered.slice(0,35))
   option(addressLabel(a),"Ouvrir cette adresse sur la carte · "+referenceLabel(a,s.code),
     ()=>displayAddress(a,s));
  if(filtered.length>35)
   option(filtered.length+" numéros dans cette voie",
      "Affiner avec le numéro de rue",()=>{});
 }catch(e){
  if(token===serial){message("Adresses locales indisponibles.");liveOption(input.value.trim(),token);}
 }
}
function territoryHint(t){
 const code=String(t.code||"");let m;
 if((m=code.match(/^132(0[1-9]|1[0-6])$/)))return "Marseille · 130"+m[1];
 if((m=code.match(/^751(0[1-9]|1[0-9]|20)$/)))return "Paris · 750"+m[1];
 if((m=code.match(/^6938([1-9])$/)))return "Lyon · 6900"+m[1];
 return "Département "+(code.startsWith("97")?code.slice(0,3):code.slice(0,2));
}
async function suggest(){
 cancelLiveSearch();const query=input.value.trim(),token=++serial;
 const raw=normal(input.value).replace(/[,;]/g," ").replace(/\s+/g," ").trim();
 const postal=raw.match(/(?:^|\s)(\d{5})(?=\s|$)/)?.[1]||null;
 const q=postal?raw.replace(new RegExp("(^|\\s)"+postal+"(?=\\s|$)")," ").replace(/\s+/g," ").trim():raw;
 activeStreet=null;clear();
 if(raw.length<2)return;
 try{
  let all=await indexPromise;
  if(token!==serial)return;
  const number=actualNumber(q);
  const territorial=await territoryPromise;
  if(token!==serial)return;

  if(postal){
    const indexPostal=await postalIndexPromise;if(token!==serial)return;
    const accepted=new Set((indexPostal[postal]||[]).map(String));
    if(!accepted.size){message("Aucune commune dans le référentiel local pour ce code postal");return;}
    all=all.filter(street=>accepted.has(street.code));
    const byCode=new Map();for(const street of all)if(!byCode.has(street.code))byCode.set(street.code,street);
    const exactCity=!number?[...byCode].filter(([code,street])=>!q||q.split(" ").every(part=>normal(street.commune).includes(part))):[];
    if(!number){
      const full=await territoryDataPromise;if(token!==serial)return;
      const cities=(full?.territoires||[]).filter(t=>accepted.has(String(t.code))&&(!q||q.split(" ").every(part=>normal(t.commune).includes(part))));
      if(cities.length){for(const t of cities)option(t.commune+" · "+postal,"Commune ou arrondissement",()=>displayTerritory(t));return;}
    }
    if(exactCity.length){
      message("Territoire associé au code postal non qualifié ; préciser la voie");return;
    }
  }
  if(!postal&&!number&&territorial){
    const exact=territorial.exact(q);
    const candidates=exact.length?exact:territorial.prefix(q);
    const sets={marseille:[13201,16],paris:[75101,20],lyon:[69381,9]};
    const spec=sets[q];
    if(spec){
      const full=await territoryDataPromise;if(token!==serial)return;
      const codes=new Set(Array.from({length:spec[1]},(_,i)=>String(spec[0]+i)));
      const arr=[...new Map((full?.territoires||[]).filter(t=>codes.has(String(t.code))).map(t=>[String(t.code),t])).values()].sort((a,b)=>Number(a.code)-Number(b.code));
      if(arr.length===spec[1]){
        option(q[0].toUpperCase()+q.slice(1)+" · tous les arrondissements",spec[1]+" arrondissements · Vue d’ensemble",()=>displayCityGroup(q[0].toUpperCase()+q.slice(1),arr));
        for(const t of arr)option(t.commune,territoryHint(t),()=>displayTerritory(t));
        return;
      }
    }
    const exactCity=candidates.filter(t=>normal(t.commune)===q);
    if(exactCity.length){
      for(const t of exactCity)option(t.commune,territoryHint(t),()=>displayTerritory(t));
      return;
    }
    for(const t of candidates)option(t.commune,territoryHint(t),()=>displayTerritory(t));
  }

  const contextCode=localContext(await territoryDataPromise);if(token!==serial)return;const found=matches(q,all,contextCode);
  if(!found.length){
    if(!suggestions.children.length)
      message("Aucune voie correspondante dans le référentiel local");
    return;
  }
  if(number){
   const loaded=await Promise.all(found.slice(0,5).map(async st=>{try{return {st,data:await loadStreet(st)}}catch(e){console.warn("BAN",st.code,st.slug,e);return {st,data:[]};}}));
   if(token!==serial)return;
   for(const {st,data} of loaded){const candidates=data.filter(a=>normal(a.numero).startsWith(number)).sort((a,b)=>Number(normal(b.numero)===number)-Number(normal(a.numero)===number)||Number(!!b.cad_parcelles)-Number(!!a.cad_parcelles));const exact=candidates.some(a=>normal(a.numero)===number);
    if(!exact&&data.length)localStreetOption(st,data,token);
    const seen=new Set();for(const a of candidates){const id=String(a.id_source_ban||a.id_ban_adresse||"")+"|"+[a.numero,a.lat,a.lon,a.cad_parcelles].join("|");if(seen.has(id))continue;seen.add(id);if(seen.size>8)break;option(addressLabel(a),(normal(a.numero)===number?"Adresse BAN · ":"Autre numéro proposé · ")+referenceLabel(a,st.code),()=>displayAddress(a,st));}
   }
   if(token===serial&&!suggestions.children.length)
    message("Aucun numéro trouvé dans les données locales ; précisez la rue ou la commune");
  }else{
   for(const s of found)
    option(streetLabel(s),"Voir les numéros de cette voie",
      ()=>{activeStreet=s;renderStreet(s,null,++serial);});
  }
 }catch(e){if(token===serial)message("Recherche locale momentanément indisponible.");}
 finally{if(token===serial)liveOption(query,token);}
}
window.CIMQuickCity=async name=>{
 input.value=String(name);clear();await suggest();
 const first=suggestions.querySelector("button.suggestion:not([data-cim-search-message]):not([data-cim-ign-action]):not([data-cim-ign-choice])");if(first)first.click();
};
function captureInput(e){
 if(e.target!==input)return;
 e.stopImmediatePropagation();
 suggest();
}
function captureFocus(e){
 if(e.target!==input)return;
 e.stopImmediatePropagation();
 suggest();
}
function captureKey(e){
 if(e.target!==input)return;
 if(e.key==="Enter"){
  e.preventDefault();e.stopImmediatePropagation();
  const first=suggestions.querySelector("button.suggestion:not([data-cim-search-message])");
  if(first){if(first.hasAttribute("data-cim-ign-choice"))first.focus();else first.click();}
 }
}
function captureClick(e){
 if(e.target===button||button.contains(e.target)){
  e.preventDefault();e.stopImmediatePropagation();
  const first=suggestions.querySelector("button.suggestion:not([data-cim-search-message])");
  if(first){if(first.hasAttribute("data-cim-ign-choice"))first.focus();else first.click();}
  else suggest();
 }
}
function init(){
 if(initialized)return;
 initialized=true;
 document.addEventListener("input",captureInput,true);
 document.addEventListener("focus",captureFocus,true);
 document.addEventListener("keydown",captureKey,true);
 document.addEventListener("click",captureClick,true);
 window.addEventListener("cim:reset-selection",()=>{cancelLiveSearch();++serial;activeStreet=null;clear();input.value="";leaveTerritory();window.CIMExternalAddress=null;window.CIMSelectedTerritory=null;if(selectedMarker){window.CIMMap?.removeLayer(selectedMarker);selectedMarker=null;}document.body.classList.remove("cim-universal-mode","cim-territory-mode","cim-home-national");document.getElementById("cimUniversalDossier")?.remove();});
 window.addEventListener("cim:address-selected",e=>{
   leaveTerritory();
   if(!e.detail?.external){
     window.CIMExternalAddress=null;
     document.body.classList.remove("cim-universal-mode");
      if(selectedMarker){
        window.CIMMap?.removeLayer(selectedMarker);
        selectedMarker=null;
      }
   }
 });
 const style=document.createElement("style");
 style.textContent=`
 body.cim-universal-mode .right .tabs,
 body.cim-universal-mode .right #detail,

 body.cim-universal-mode .left .cim-fold{display:none!important}
 #cimUniversalDossier{border-top:1px solid #dce4ef}

 body:not(.cim-universal-mode) #cimUniversalDossier,
 body.cim-territory-mode .right .tabs,
 body.cim-territory-mode .right #detail,
 body.cim-territory-mode .right .cim-fold,
 body.cim-territory-mode .left .cim-fold,
 body.cim-territory-mode:not(.cim-parcel-comparables-active) #cimNearbyComparables,
 body.cim-territory-mode:not(.cim-parcel-comparables-active) #cimNearbyMedian{
   display:none!important
 }
 `;
 document.head.append(style);
 const replayParcel=async target=>{
  const map=window.CIMMap,ticket=serial;if(!map)return;
  map.setView([target.lat,target.lon],17,{animate:false});const deadline=Date.now()+15000;
  while(Date.now()<deadline&&serial===ticket){
   const cad=window.CIMCadastreMarseille,current=cad?.getSelection?.();if(current)return;
   const center=map.getCenter();if(Math.abs(center.lat-target.lat)>.002||Math.abs(center.lng-target.lon)>.002||map.getZoom()<16)return;
   const parcel=cad?.visible?.().find(x=>x.idu===target.idu&&String(x.code)===target.idu.slice(0,5));
   if(parcel&&Array.isArray(parcel.bbox)&&target.lon>=parcel.bbox[0]-.00002&&target.lon<=parcel.bbox[2]+.00002&&target.lat>=parcel.bbox[1]-.00002&&target.lat<=parcel.bbox[3]+.00002){cad.highlight(parcel);window.dispatchEvent(new CustomEvent('cim:parcel-requested',{detail:parcel}));return;}
   await new Promise(resolve=>setTimeout(resolve,200));
  }
  if(serial===ticket)message('Parcelle du lien non retrouvée à ce cadrage. La carte reste centrée sur la localisation indiquée.');
 };
 const directInitialSerial=serial;
 const direct=async()=>{
  if(serial!==directInitialSerial)return;
  const ticket=serial,active=()=>ticket===serial;
  const params=new URLSearchParams(location.search);
  const c=params.get("code"),v=params.get("voie"),n=params.get("numero"),t=params.get("territoire"),adr=params.get("adresse")||params.get("q"),ban=params.get("ban");
  const validCode=x=>x&&/^(?:[0-9]{5}|2[AB][0-9]{3})$/.test(x);
  if(validCode(c)&&v&&n&&v.length<160&&n.length<16){
    try{
     const all=await indexPromise;if(!active())return;const wanted=all.filter(x=>x.code===c&&normal(x.slug)===normal(v));
     if(wanted.length!==1){input.value=n+" "+v;await suggest();return;}
     const parcel=params.get("parcelle"),hasPoint=params.has('lat')||params.has('lon'),point=hasPoint?window.CIMShareLink?.coords(params.get('lat'),params.get('lon')):null;const validBan=!ban||window.CIMShareLink?.banOK(ban,c);const streetRows=await loadStreet(wanted[0]);const aliasBundle=ban&&validBan?await getBundle(c):null;const effectiveBan=ban&&validBan&&window.CIMShareLink?.resolveBan?window.CIMShareLink.resolveBan(ban,c,streetRows.map(x=>String(x.id_source_ban||x.id_ban_adresse||"")),aliasBundle?.aliases):ban;const a=streetRows.filter(x=>validBan&&(!hasPoint||point)&&normal(x.numero)===normal(n)&&(!ban||String(x.id_source_ban||x.id_ban_adresse||"")===effectiveBan)&&(!parcel||String(x.cad_parcelles||"").replace(/\s/g,"")===parcel.replace(/\s/g,""))&&(ban||!point||Math.abs(Number(x.lat)-point.lat)<=.000000051&&Math.abs(Number(x.lon)-point.lon)<=.000000051));
     if(!active())return;
     if(a.length===1){displayAddress(a[0],wanted[0]);return;}
     input.value=n+" "+v+" "+wanted[0].commune;await suggest();
    }catch{if(active())message("Adresse demandée indisponible.");}
  }else if(validCode(t)){
    try{
     const j=await CIM317Fetch(root+"territoires-navigation.json?v=20261231-pci92-1").then(r=>r.json());if(!active())return;
     const parent={75056:["Paris",75101,20],13055:["Marseille",13201,16],69123:["Lyon",69381,9]}[t];
     if(parent){
       const codes=new Set(Array.from({length:parent[2]},(_,i)=>String(parent[1]+i)));
       const arr=[...new Map(j.territoires.filter(x=>codes.has(String(x.code))).map(x=>[String(x.code),x])).values()].sort((a,b)=>Number(a.code)-Number(b.code));
       if(arr.length===parent[2]){displayCityGroup(parent[0],arr);return;}
     }
     let item=j.territoires.find(x=>String(x.code)===t);
     if(!item){
      const features=await fetch("cim-prix-residentiel.json?v=20261231-ban33-1").then(r=>r.json());if(!active())return;
      const f=features.features.find(x=>String(x.properties.code)===t);
      if(f){const b=L.geoJSON(f).getBounds();item={code:t,commune:f.properties.nom,emprise:[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()],voies:"non qualifiées",adresses:"non qualifiées"};}
     }
     if(!item&&window.CIMBanLive&&window.AbortController){const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);try{item=await window.CIMBanLive.commune(t,controller.signal);if(!active())return;}finally{clearTimeout(timeout);}}
     if(!active())return;
     if(item){displayTerritory(item);const municipal=params.get("municipal");if(municipal&&/^[a-z0-9-]{1,60}$/.test(municipal))window.dispatchEvent(new CustomEvent("cim:municipal-requested",{detail:{code:t,id:municipal}}));const quarter=params.get("quartier");if(quarter&&quarter.length<=180)window.dispatchEvent(new CustomEvent("cim:quartier-requested",{detail:{code:t,name:quarter}}));const parcel=window.CIMShareLink?.parseParcel(params,t,item.emprise);if(parcel)replayParcel(parcel);else if(params.has('parcelle'))message('Lien cadastral incomplet ou non valide ; choisissez une parcelle sur la carte.');}else message("Territoire demandé indisponible.");
    }catch{if(active())message("Territoire demandé indisponible.");}
  }else if(adr&&adr.length<200){
    input.value=adr;const ownTicket=serial+1;await suggest();if(serial!==ownTicket||input.value!==adr)return;
    const directMatches=[...suggestions.querySelectorAll("button.suggestion")].filter(x=>normal(x.querySelector("strong")?.textContent)===normal(adr));
    if(directMatches.length===1)directMatches[0].click();
  }
 };
 if(window.CIMMap)direct();else window.addEventListener("cim:ready",direct,{once:true});
}
if(document.readyState==="loading")
 document.addEventListener("DOMContentLoaded",init,{once:true});
else init();
})();


