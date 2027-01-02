
(function(){
"use strict";
const ROOT="runtime/comparables-spatial/";
let staticController=new AbortController(),pageLeaving=false,indexPromise=null;
function staticURL(name){return ROOT+name;}
async function fetchStaticJSON(path,gzip=false){
 const signal=staticController.signal;
 const url=new URL(staticURL(path),document.baseURI).href;
 for(let attempt=0;attempt<2;attempt++){
  if(signal.aborted)throw new DOMException("Aborted","AbortError");
  let phase="fetch",httpStatus=null;
  try{
   const r=await fetch(url,{signal});
   httpStatus=r.status;
   if(!r.ok)throw Error("HTTP "+r.status);
   phase="body";
   if(gzip){
    const bytes=new Uint8Array(await r.arrayBuffer());
    phase="decode";
    return await window.CIMGzip.json(bytes);
   }
   phase="parse";
   return await r.json();
  }catch(cause){
   if(signal.aborted||cause?.name==="AbortError")throw cause;
   const retryable=httpStatus===429||httpStatus>=500&&httpStatus<=599||
      (cause instanceof TypeError&&phase!=="decode");
   const error=new Error("Comparables "+url+" ["+phase+(httpStatus===null?"":" HTTP "+httpStatus)+"] : "+String(cause?.message||cause));
   error.cause=cause;
   if(!retryable||attempt===1)throw error;
   console.warn("Comparables : nouvelle tentative",url,phase,httpStatus,cause);
   await new Promise(resolve=>setTimeout(resolve,300));
  }
 }
}
function getIndex(){
 if(!indexPromise){
   const pending=fetchStaticJSON("index.json?v=20270101-gzip2").catch(e=>{
     if(indexPromise===pending)indexPromise=null;
     throw e;
   });
   indexPromise=pending;
 }
 return indexPromise;
}
async function fetchComparablesJSON(name){
 const idx=await getIndex();const gz=idx.gzip_files;
 if(!/^(?:\d{2}|2[AB])\d{3}(?:-pieces|-dvf-ban-v2)?\.json$/.test(name))throw Error('Nom comparables incompatible');
 if(gz!==undefined&&(!Array.isArray(gz)||new Set(gz).size!==gz.length||gz.some(x=>typeof x!=='string'||!/^(?:\d{2}|2[AB])\d{3}(?:-pieces|-dvf-ban-v2)?\.json$/.test(x))))throw Error('Manifeste comparables incompatible');
 const use=Array.isArray(gz)&&gz.includes(name);
 return fetchStaticJSON(name+(use?'.gz':''),use);
}
const cache=new Map();
// Respect the exact historical file declared by the spatial index.
function indexedSource(idx,code){
  if(!/^(?:\d{2}|2[AB])\d{3}$/.test(code)||!Object.prototype.hasOwnProperty.call(idx.territories||{},code))
    throw Error("Territoire spatial inconnu");
  const m=idx.territories[code];
  if(!m||![code+".json",code+"-dvf-ban-v2.json"].includes(m.file)||!Number.isInteger(m.count)||m.count<0)
    throw Error("Index spatial incompatible "+code);
  return m;
}
// CIM_PUB03X13_PIECES
// CIM_DATA_PIECES_TOUS_TERRITOIRES
const allPiecesCache=new Map();
function loadPiecesAny(code){
  if(!allPiecesCache.has(code)){
    const pending=getIndex().then(idx=>{
      const m=indexedSource(idx,code);
      // BAN historical variants have no aligned pieces index.
      if(m.file!==code+".json")return null;
      return fetchComparablesJSON(code+"-pieces.json")
      .then(data=>{
        if(data.code!==code||!Array.isArray(data.pieces)||data.pieces.length!==m.count)
          throw Error("Pièces DVF "+code+" : index incompatible");
        return data.pieces;
      });
      })
      .catch(error=>{
        if(allPiecesCache.get(code)===pending)allPiecesCache.delete(code);
        throw error;
      });
    allPiecesCache.set(code,pending);
  }
  return allPiecesCache.get(code);
}

let pieces13205Promise=null;
function loadPieces13205(){
 if(!pieces13205Promise){
  const pending=fetchComparablesJSON("13205-pieces.json")
   .then(d=>{
    if(!Array.isArray(d.pieces)||d.pieces.length!==5204)
     throw Error("Index pièces incompatible");
    return d.pieces;
   })
   .catch(e=>{if(pieces13205Promise===pending)pieces13205Promise=null;throw e;});
  pieces13205Promise=pending;
 }
 return pieces13205Promise;
}

let generation=0, radius=100, selectedKey=null,liveRequested=false,liveController=null,parcelAnchor=null;
let layer=null, circle=null, selectedGroup=null;
let visibleGroups=[], currentMatches=[], liveLabelsEligible=false, labelMap=null;

const panel=document.createElement("section");
panel.id="cimNearbyComparables";
panel.style.cssText="padding:13px;margin:0 0 14px;border:1px solid #d4dfeb;border-radius:10px;background:#f8fbff;font:13px/1.4 system-ui;color:#172b48";
const title=document.createElement("strong");
title.textContent="Comparables à proximité";
title.style.cssText="display:block;font-size:15px;margin-bottom:9px";
const controls=document.createElement("div");
controls.style.cssText="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-bottom:10px";

const filters=document.createElement("div");
filters.style.cssText="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin-bottom:10px";
function field(label,el){
 const wrap=document.createElement("label");
 wrap.style.cssText="display:grid;gap:3px;font-size:11px;font-weight:600";
 const span=document.createElement("span");span.textContent=label;
 el.style.cssText="width:100%;min-width:0;box-sizing:border-box;padding:7px;border:1px solid #abc0dc;border-radius:6px;background:white";
 wrap.append(span,el);filters.append(wrap);
 return el;
}
function selection(items){
 const el=document.createElement("select");
 for(const [v,t] of items){
  const option=document.createElement("option");
  option.value=v;option.textContent=t;el.append(option);
 }
 return el;
}
const kind=field("Type de bien",selection([
 ["all","Tous les biens"],["Appartement","Appartement"],["Maison","Maison"]
]));
kind.id="cimMainType";
const period=field("Période",selection([
 ["all","5 ans (juil. 2021 – juin 2026)"],["1","1 an (juil. 2025 – juin 2026)"],["3","3 ans (juil. 2023 – juin 2026)"]
]));
function numeric(id){
 const el=document.createElement("input");
 el.type="number";el.min="0";el.placeholder="Libre";el.id=id;
 return el;
}
const surfaceMin=field("Surface min. m²",numeric("cimSurfaceMin"));
const surfaceMax=field("Surface max. m²",numeric("cimSurfaceMax"));
const priceMin=field("Prix min. €",numeric("cimPrixMin"));
const priceMax=field("Prix max. €",numeric("cimPrixMax"));
const filterHelp=document.createElement("small");
filterHelp.style.cssText="display:block;color:#637187;margin-bottom:8px";
filterHelp.textContent="Pièces : à raccorder aux transactions DVF détaillées. Prix et €/m² issus des comparables calculés.";

const status=document.createElement("div");
status.setAttribute("role","status");
status.style.cssText="font-weight:650;margin-bottom:7px";
const selected=document.createElement("div");
const list=document.createElement("div");
list.className="cim-nearby-sale-list";list.style.cssText="display:grid;gap:6px;max-height:340px;overflow-y:auto";
const note=document.createElement("small");
note.textContent="Distances approximatives entre coordonnées d'adresse et centroïdes cadastraux. Comparables DVF calculés, pas nécessairement des transactions distinctes.";
note.style.cssText="display:block;color:#637187;margin-top:9px";
const medianBox=document.createElement("section");
medianBox.id="cimNearbyMedian";
const medianStyle=document.createElement("style");medianStyle.textContent="#cimNearbyMedian:empty{display:none}";document.head.append(medianStyle);
medianBox.style.cssText=[
  "background:#e8f0ff",
  "border:2px solid #0A3A8F",
  "border-radius:11px",
  "padding:14px 15px",
  "margin:10px 0 13px",
  "text-align:center"
].join(";");
const liveButton=document.createElement('button');liveButton.type='button';liveButton.textContent='Charger les comparables DVF en direct';liveButton.style.cssText='display:block;width:100%;min-height:44px;background:#1468ab;color:white;border:0;border-radius:8px;font-weight:700;margin:5px 0 10px;cursor:pointer';const periodWrap=period.parentElement;periodWrap.style.display='none';periodWrap.style.margin='0 0 9px';function activateLive(){document.body.classList.toggle('cim-parcel-comparables-active',!!parcelAnchor);if(!liveRequested)period.value='1';liveRequested=true;periodWrap.style.display='grid';window.CIM328Volets?.show('left',true);update();}
 liveButton.addEventListener('click',activateLive);window.CIMNearbyLive={activate:activateLive};
 panel.append(title,status,medianBox,liveButton,periodWrap,controls,filters,selected,list);


// CIM_PUB03X09_FILTERS — panneau unique et filtres DVF disponibles.
let activePieces=new Set();
const filterTrigger=document.createElement("button");
filterTrigger.type="button";
filterTrigger.textContent="☷ Filtres";
filterTrigger.style.cssText="display:block;width:100%;padding:11px;margin:0 0 10px;background:#1685ed;color:white;border:0;border-radius:8px;font:700 15px system-ui;cursor:pointer";
panel.insertBefore(filterTrigger,controls);
filters.style.display="none";
filterHelp.textContent="Critères appliqués aux comparables calculés. Les pièces nécessitent des données détaillées vérifiées.";

const filterOverlay=document.createElement("div");
filterOverlay.id="cimFilterOverlay";
filterOverlay.hidden=true;
filterOverlay.style.cssText="position:fixed;inset:0;z-index:99999;background:rgba(12,30,52,.38);overflow:auto;padding:15px;box-sizing:border-box";
const filterDialog=document.createElement("section");
filterDialog.setAttribute("role","dialog");
filterDialog.setAttribute("aria-modal","true");
filterDialog.setAttribute("aria-label","Filtres immobiliers");
filterDialog.style.cssText="max-width:590px;margin:30px auto;background:#fff;border-radius:13px;padding:24px;color:#243047;box-shadow:0 16px 60px #0003;font:15px/1.5 system-ui";
filterDialog.innerHTML=`
<div style="display:flex;justify-content:space-between;align-items:center">
 <strong style="font-size:24px">Filtres</strong>
 <button type="button" data-filter-close aria-label="Fermer" style="font-size:25px;background:none;border:0;cursor:pointer">×</button>
</div>
<h3>Type de bien</h3>
<div style="display:flex;flex-wrap:wrap;gap:20px">
 <label><input type="checkbox" data-filter-type="Maison" checked> Maison</label>
 <label><input type="checkbox" data-filter-type="Appartement" checked> Appartement</label>
</div>
<hr style="margin:23px 0;border:0;border-top:1px solid #ddd">
<h3>Nombre de pièces</h3>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
 <label><input type="checkbox" data-filter-pieces="1"> Studio</label>
 <label><input type="checkbox" data-filter-pieces="2"> 2 pièces</label>
 <label><input type="checkbox" data-filter-pieces="3"> 3 pièces</label>
 <label><input type="checkbox" data-filter-pieces="4"> 4 pièces</label>
 <label><input type="checkbox" data-filter-pieces="5+"> 5 pièces et +</label>
</div>

<hr style="margin:23px 0;border:0;border-top:1px solid #ddd">
<h3>Prix de vente</h3>
<div data-filter-price-label style="margin-bottom:8px"></div>
<label style="display:block">Minimum
 <input data-filter-price-min type="range" min="0" max="2000000" step="10000" value="0" style="display:block;width:100%">
</label>
<label style="display:block">Maximum
 <input data-filter-price-max type="range" min="0" max="2000000" step="10000" value="2000000" style="display:block;width:100%">
</label>
<hr style="margin:23px 0;border:0;border-top:1px solid #ddd">
<h3>Surface</h3>
<div data-filter-surface-label style="margin-bottom:8px"></div>
<label style="display:block">Minimum
 <input data-filter-surface-min type="range" min="0" max="500" step="5" value="0" style="display:block;width:100%">
</label>
<label style="display:block">Maximum
 <input data-filter-surface-max type="range" min="0" max="500" step="5" value="500" style="display:block;width:100%">
</label>
<div style="display:flex;justify-content:space-between;gap:12px;margin-top:25px">
 <button type="button" data-filter-reset style="padding:12px;border:1px solid #b9c8db;border-radius:8px;background:white;cursor:pointer">Effacer</button>
 <button type="button" data-filter-apply style="padding:12px 22px;border:0;border-radius:8px;background:#1685ed;color:white;font-weight:700;cursor:pointer">Appliquer</button>
</div>`;
filterOverlay.append(filterDialog);

const filterQ=selector=>filterDialog.querySelector(selector);
const priceLow=filterQ("[data-filter-price-min]");
const priceHigh=filterQ("[data-filter-price-max]");
const areaLow=filterQ("[data-filter-surface-min]");
const areaHigh=filterQ("[data-filter-surface-max]");
const money=v=>Number(v).toLocaleString("fr-FR")+" €";
function renderFilterLabels(){
 filterQ("[data-filter-price-label]").textContent=
  (Number(priceLow.value)===0?"Prix minimum libre":money(priceLow.value))+
  " — "+(Number(priceHigh.value)===2000000?"Prix maximum libre":money(priceHigh.value));
 filterQ("[data-filter-surface-label]").textContent=
  (Number(areaLow.value)===0?"Surface minimum libre":areaLow.value+" m²")+
  " — "+(Number(areaHigh.value)===500?"Surface maximum libre":areaHigh.value+" m²");
}
function filterRange(a,b,changed){
 if(Number(a.value)>Number(b.value)){
  if(changed===a)b.value=a.value;else a.value=b.value;
 }
 renderFilterLabels();
}
priceLow.addEventListener("input",()=>filterRange(priceLow,priceHigh,priceLow));
priceHigh.addEventListener("input",()=>filterRange(priceLow,priceHigh,priceHigh));
areaLow.addEventListener("input",()=>filterRange(areaLow,areaHigh,areaLow));
areaHigh.addEventListener("input",()=>filterRange(areaLow,areaHigh,areaHigh));

function closeFilter(){
 filterOverlay.hidden=true;
 filterTrigger.focus();
}
filterTrigger.addEventListener("click",()=>{
 const current=kind.value;
 for(const box of filterDialog.querySelectorAll("[data-filter-type]")){
  box.checked=current==="all"||box.dataset.filterType===current;
 }
 for(const box of filterDialog.querySelectorAll("[data-filter-pieces]"))
  box.checked=activePieces.has(box.dataset.filterPieces);
 priceLow.value=priceMin.value||0;
 priceHigh.value=priceMax.value||2000000;
 areaLow.value=surfaceMin.value||0;
 areaHigh.value=surfaceMax.value||500;
 renderFilterLabels();
 filterOverlay.hidden=false;
 filterQ("[data-filter-close]").focus();
});
filterQ("[data-filter-close]").addEventListener("click",closeFilter);
filterOverlay.addEventListener("click",e=>{
 if(e.target===filterOverlay)closeFilter();
});
filterOverlay.addEventListener("keydown",e=>{
 if(e.key==="Escape")closeFilter();
});
filterQ("[data-filter-reset]").addEventListener("click",()=>{
 for(const box of filterDialog.querySelectorAll("[data-filter-type]"))box.checked=true;
 for(const box of filterDialog.querySelectorAll("[data-filter-pieces]"))
  box.checked=false;
 priceLow.value=0;priceHigh.value=2000000;
 areaLow.value=0;areaHigh.value=500;
 renderFilterLabels();
});
filterQ("[data-filter-apply]").addEventListener("click",()=>{
 const checked=[...filterDialog.querySelectorAll("[data-filter-type]:checked")]
  .map(box=>box.dataset.filterType);
 if(!checked.length){
  filterQ("[data-filter-price-label]").textContent="Sélectionnez au moins un type de bien.";
  return;
 }
 kind.value=checked.length===2?"all":checked[0];
 activePieces=new Set(
  [...filterDialog.querySelectorAll("[data-filter-pieces]:checked")]
   .map(box=>box.dataset.filterPieces)
 );
 priceMin.value=Number(priceLow.value)===0?"":priceLow.value;
 priceMax.value=Number(priceHigh.value)===2000000?"":priceHigh.value;
 surfaceMin.value=Number(areaLow.value)===0?"":areaLow.value;
 surfaceMax.value=Number(areaHigh.value)===500?"":areaHigh.value;
 const legacy=document.getElementById("typeFilter");
 if(legacy)legacy.value=kind.value;
 update();
 closeFilter();
});
if(document.body)document.body.append(filterOverlay);
else document.addEventListener("DOMContentLoaded",()=>document.body.append(filterOverlay),{once:true});

function price(v){return Math.round(v).toLocaleString("fr-FR")+" €/m²";}
function median(values){
  const a=[...values].sort((x,y)=>x-y);
  if(!a.length)return null;
  const i=Math.floor(a.length/2);
  return a.length%2?a[i]:(a[i-1]+a[i])/2;
}
function quantile(values,q){
  const a=[...values].sort((x,y)=>x-y);
  if(!a.length)return null;
  const p=(a.length-1)*q,l=Math.floor(p),h=Math.ceil(p);
  return a[l]+(a[h]-a[l])*(p-l);
}
// Comparables à vérifier : aucun acte retiré ni valeur modifiée automatiquement.
// Seuil de repérage indicatif, par type de bien, hors interprétation juridique.
function reviewFlags(matches){
 const byType=new Map();
 for(const m of matches){if(!byType.has(m.type))byType.set(m.type,[]);byType.get(m.type).push(m);}
 const flags=new Map(),insufficient=new Set();
 for(const [type,items] of byType){
  if(!['Maison','Appartement'].includes(type)){insufficient.add(type||'type non établi');continue;}
  const prices=items.map(m=>Number(m.price)).filter(p=>Number.isFinite(p)&&p>0);
  if(prices.length<5){insufficient.add(type);continue;}
  const med=median(prices);
  for(const m of items){
   if(m.price<med/4)flags.set(m,"Prix inférieur au quart de la médiane des "+type.toLowerCase()+"s du périmètre.");
   else if(m.price>med*4)flags.set(m,"Prix supérieur à quatre fois la médiane des "+type.toLowerCase()+"s du périmètre.");
  }
 }
 return {flags,insufficient};
}
function marketStats(matches,excluded,groups){
 const chosen=matches.filter(m=>!excluded.has(m));
 return {n:chosen.length,positions:groups.filter(g=>g.items.some(m=>!excluded.has(m))).length,
  median:median(chosen.map(m=>m.price)),
  mean:chosen.length?chosen.reduce((acc,m)=>acc+m.price,0)/chosen.length:null};
}
function renderMarketReview(matches,groups,type,liveResult){
 const canShow=!liveResult||liveResult.complete;
 const {flags,insufficient}=canShow?reviewFlags(matches):{flags:new Map(),insufficient:new Set()};
 const excluded=new Set(),boxes=new Map(),summary=document.createElement("div");
 summary.setAttribute("aria-live","polite");summary.setAttribute("aria-atomic","true");
 const raw=marketStats(matches,new Set(),groups);
 const reset=document.createElement("button");reset.type="button";reset.textContent="Tout retenir dans le calcul";
 reset.style.cssText="width:100%;min-height:44px;margin-top:8px;border:1px solid #9db9dd;border-radius:8px;background:white;color:#0A3A8F;font-weight:700;cursor:pointer";
 function render(){
  const stats=marketStats(matches,excluded,groups);summary.replaceChildren();
  text(summary,"MÉDIANE · "+(type==="all"?"TOUS BIENS":type.toUpperCase())+
   " · "+(radius>=1000?(radius/1000)+" KM":radius+" M"),"font-size:11px;font-weight:800;letter-spacing:1px;color:#395781");
  if(stats.n>=5&&canShow){
   text(summary,price(stats.median),"font-size:30px;font-weight:900;color:#0A3A8F;line-height:1.3;margin:5px 0");
   text(summary,"Moyenne des prix au m² : "+price(stats.mean),"font-size:13px;font-weight:650;color:#334866");
   text(summary,stats.n+" comparables calculés · "+stats.positions+" positions cadastrales","font-size:12px;font-weight:650;color:#334866");
   text(summary,"Indicateur de marché, pas estimation du bien","font-size:11px;color:#617089;margin-top:7px");
  }else{
   text(summary,"Données insuffisantes","font-size:19px;font-weight:800;color:#93521a;margin:6px 0");
   text(summary,stats.n+" comparables · "+stats.positions+" positions","font-size:12px;color:#617089");
  }
  if(matches.length){
   text(summary,stats.n+" retenus sur "+raw.n+" · "+excluded.size+" écartés volontairement","font-size:12px;font-weight:700;color:#334866;margin-top:6px");
   if(excluded.size&&raw.n>=5&&canShow)text(summary,"Tous les actes : médiane "+price(raw.median)+" · moyenne "+price(raw.mean),"font-size:12px;color:#617089");
  }
 }
 medianBox.replaceChildren(summary);
 if(matches.length){
  const explanation=document.createElement("details");
  const heading=document.createElement("summary");heading.textContent=!canShow||(!flags.size&&insufficient.size===new Set(matches.map(m=>m.type||"type non établi")).size)?"Prix à vérifier · repérage indisponible":flags.size+" prix à vérifier · méthode";heading.style.cssText="cursor:pointer;font-size:12px;color:#385675;padding:8px 0";
  explanation.append(heading);
  text(explanation,"Repérage indicatif : prix au m² inférieur à 25 % ou supérieur à 400 % de la médiane du même type de bien, calculée avant toute désélection, à partir de cinq observations au minimum. Un écart ne prouve ni une erreur ni une vente particulière. Lisez la fiche avant de modifier le calcul.","font-size:12px;text-align:left;color:#48617c");
  if(insufficient.size)text(explanation,"Repérage indisponible faute de cinq observations pour : "+[...insufficient].join(", ")+".","font-size:12px;text-align:left;color:#48617c");
  if(!canShow)text(explanation,"Recherche partielle : ni repérage atypique ni indicateur de marché, même après sélection.","font-size:12px;text-align:left;color:#48617c");
  text(explanation,"La carte et la liste gardent tous les actes du périmètre ; seules les statistiques tiennent compte de votre sélection. Toute nouvelle recherche rétablit l’ensemble.","font-size:12px;text-align:left;color:#48617c");
  medianBox.append(explanation,reset);
 }
 reset.addEventListener("click",()=>{excluded.clear();for(const box of boxes.values())box.checked=true;render();});
 render();
 return {flags,boxes,excluded,render};
}
function reviewCard(m,cardElement,review){
 const wrap=document.createElement("div");wrap.className="cim-comparable-review-card";
 wrap.style.cssText="border:1px solid #dce4ee;border-radius:10px;background:white;overflow:hidden";
 cardElement.style.border="0";wrap.append(cardElement);
 const flag=review.flags.get(m);
 if(flag)text(wrap,"Prix à vérifier · "+flag,"color:#385675;font-size:12px;font-weight:700;padding:0 12px 4px");
 const label=document.createElement("label");
 label.style.cssText="display:flex;align-items:center;gap:8px;padding:4px 12px;min-height:44px;box-sizing:border-box;border-top:1px solid #e3eaf2;cursor:pointer;color:#334866;font-size:13px";
 const box=document.createElement("input");box.type="checkbox";box.checked=true;
 box.style.cssText="width:20px;height:20px;flex-shrink:0;accent-color:#0A3A8F";
 box.setAttribute("aria-label","Retenir dans le calcul : "+((m.numero+" "+m.voie).trim()||"Adresse non renseignée")+" · "+dateFr(m.date)+" · "+price(m.price));
 label.append(box,document.createTextNode("Retenir dans le calcul"));wrap.append(label);review.boxes.set(m,box);
 box.addEventListener("change",()=>{if(box.checked)review.excluded.delete(m);else review.excluded.add(m);review.render();});
 return wrap;
}
function distance(a,b,c,d){
  const rad=Math.PI/180, dy=(d-b)*rad,dx=(c-a)*rad;
  const h=Math.sin(dy/2)**2+
    Math.cos(b*rad)*Math.cos(d*rad)*Math.sin(dx/2)**2;
  return 12742000*Math.asin(Math.min(1,Math.sqrt(h)));
}
function overlaps(b,lon,lat,r){
  const y=r/110900,x=r/(111320*Math.max(.2,Math.cos(lat*Math.PI/180)));
  return Array.isArray(b)&&b[0]<=lon+x&&b[2]>=lon-x&&
         b[1]<=lat+y&&b[3]>=lat-y;
}
function load(code){
  if(!cache.has(code)){
    const pending=getIndex().then(idx=>{
      const m=indexedSource(idx,code);
      return fetchComparablesJSON(m.file).then(j=>{
        if(j.code!==code||!Array.isArray(j.rows)||j.rows.length!==m.count)
          throw Error("Format "+code);
        if(m.file!==code+".json"&&JSON.stringify(j.fields)!==JSON.stringify(idx.fields))
          throw Error("Champs spatiaux incompatibles "+code);
        return j.rows;
      });
    }).catch(e=>{if(cache.get(code)===pending)cache.delete(code);throw e;});
    cache.set(code,pending);
  }
  return cache.get(code);
}
function text(parent,value,css){
  const el=document.createElement("div");
  el.textContent=value;
  if(css)el.style.cssText=css;
  parent.append(el);
  return el;
}
function clear(){
  liveButton.disabled=false;
  window.CIMNearbyVisibleMatches=0;
  const count=document.getElementById('visibleCount');if(count)count.textContent='—';
  if(layer)layer.clearLayers();
  if(circle){window.CIMMap?.removeLayer(circle);circle=null;}
  selected.replaceChildren();
  selectedGroup=null;
  list.replaceChildren();
  visibleGroups=[];
  currentMatches=[];liveLabelsEligible=false;
}
function mountMap(){
  const map=window.CIMMap;
  if(!map||!window.L)return false;
  if(labelMap!==map){labelMap?.off("moveend zoomend",syncPriceLabels);labelMap=map;map.on("moveend zoomend",syncPriceLabels);}
  if(!layer){
    layer=L.layerGroup().addTo(map);
    window.CIMNearbyMapActive=true;
    window.CIMLegacyMarkerLayer?.clearLayers();
    window.CIMLegacyMarkerLayer&&map.removeLayer(window.CIMLegacyMarkerLayer);
  }
  return true;
}
// Price labels are optional visual detail: only one signed sale, at street zoom, and no crowded map.
function syncPriceLabels(){
 const map=window.CIMMap;if(!map||!window.L)return;
 const visible=liveLabelsEligible&&map.getZoom()>=16?visibleGroups.filter(g=>map.getBounds().contains([g.lat,g.lon])):[];
 const show=visible.length<=20?new Set(visible):new Set();
 for(const g of visibleGroups){if(!g.marker)continue;const allowed=show.has(g)&&g.items.length===1&&Number(g.items[0].value)>0;
 if(allowed&&!g.marker.getTooltip()){const label=document.createElement("span");label.textContent=Math.round(Number(g.items[0].value)).toLocaleString("fr-FR")+" €";g.marker.bindTooltip(label,{permanent:true,direction:"top",offset:[0,-8],className:"cim-map-signed-price",interactive:false});}
 else if(!allowed&&g.marker.getTooltip())g.marker.unbindTooltip();
 }
}
function card(m,signed){
  const el=document.createElement("button");
  el.type="button";el.className="cim-sale-card";
  el.style.cssText="width:100%;text-align:left;background:white;border:1px solid #dce4ee;border-radius:9px;padding:12px;color:#172b48;cursor:pointer";
  const address=(m.numero+" "+m.voie).trim()||"Adresse non renseignée";
  text(el,address+" · "+Math.round(m.d)+" m","font-size:14px;font-weight:750");
  const amount=Number(m.value)>0?Math.round(Number(m.value)).toLocaleString("fr-FR")+" €":null;
  if(amount)text(el,amount,"font-size:20px;line-height:1.3;font-weight:850;color:#0A3A8F;margin-top:3px");
  text(el,[m.type,Number(m.surface)>0?m.surface+" m²":null,Number.isInteger(m.pieces)&&m.pieces>0?(m.pieces===1?"1 pièce":m.pieces+" pièces"):null,Number(m.price)>0?price(m.price):null].filter(Boolean).join(" · "),"font-size:13px;font-weight:600;color:#334866");
  text(el,(signed?"Vente DVF":"Comparable calculé")+" · "+dateFr(m.date),"color:#637187;font-size:12px;margin-top:4px");
  if(signed&&m.nature&&m.nature!=="Vente")text(el,"Nature : "+m.nature,"color:#385675;font-size:12px;margin-top:3px");
  el.addEventListener("click",()=>chooseSale(m,visibleGroups.find(g=>g.items.includes(m))));
  return el;
}
function placeSelection(){
  const right=document.querySelector(".right");
  const headNode=right?.querySelector(".right-head");
  if(headNode&&selected.parentElement!==right)
    headNode.insertAdjacentElement("afterend",selected);
  selected.style.cssText=
    "margin-bottom:10px;padding:9px;border-left:3px solid #0A3A8F;background:#edf4ff";
}
function comparableContext(){
  const right=document.querySelector(".right");
  const eyebrow=right?.querySelector(".right-head .eyebrow");
  if(eyebrow)eyebrow.textContent="Adresse étudiée · comparables";
  const heading=document.getElementById("detailTitle");
  const searched=document.getElementById("search")?.value?.trim();
  if(heading&&searched)heading.textContent=searched;
  const subtitle=document.getElementById("detailSubtitle");
  if(subtitle)subtitle.textContent=
    "Vente comparable sélectionnée ci-dessous";
  document.getElementById("detail")?.replaceChildren();
}
function dateFr(value){const a=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value||"");return a?a[3]+"/"+a[2]+"/"+a[1]:(value||"Date non renseignée");}
function chooseSale(m,group,moveMap=true){
  if(!m||!group)return;
  const ordered=[...group.items].sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(a.parcelle||" ").localeCompare(String(b.parcelle||" ")));
  const index=ordered.indexOf(m);if(index<0)return;
  selectedGroup=group.id;comparableContext();selected.replaceChildren();placeSelection();
  window.CIM328Volets?.show('right',true);
  const nav=document.createElement('div');nav.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:12px';
  const step=(delta,label,aria)=>{const btn=document.createElement('button');btn.type='button';btn.textContent=label;btn.setAttribute('aria-label',aria);btn.disabled=index+delta<0||index+delta>=ordered.length;btn.style.cssText='min-height:44px;min-width:44px;border:1px solid #9db9dd;border-radius:9px;background:#fff;color:#153a66;font-weight:800;cursor:pointer;opacity:'+(btn.disabled?'.4':'1');btn.addEventListener('click',()=>{chooseSale(ordered[index+delta],group,false);selected.querySelector(delta<0?'button:first-child':'button:last-child')?.focus()});return btn};
  if(ordered.length>1){nav.append(step(-1,'‹','Vente précédente'));text(nav,'Vente '+(index+1)+' sur '+ordered.length,'font-weight:800;font-size:13px');nav.append(step(1,'›','Vente suivante'));selected.append(nav)}
  text(selected,(m.numero+" "+m.voie).trim()||'Adresse non établie','font-weight:850;font-size:18px;margin:6px 0');
  text(selected, dateFr(m.date)+" · "+Math.round(m.d)+" m",'font-size:13px;color:#425875');
  text(selected,Number(m.value)>0?Math.round(Number(m.value)).toLocaleString('fr-FR')+' €':'Prix non renseigné','font-weight:850;font-size:26px;color:#0A3A8F;margin:7px 0');
  text(selected,price(m.price)+' · '+m.type+(Number(m.surface)>0?' · '+m.surface+' m²':'')+(m.pieces?' · '+m.pieces+' pièce(s)':''),'font-weight:700;color:#163d67');
  if(ordered.length>1)text(selected,'Transactions sur la même parcelle ou position cartographique, pas nécessairement le même logement.','font-size:11px;color:#425875;margin-top:8px');
  const flag=group.review?.flags.get(m);if(flag)text(selected,"Prix à vérifier : "+flag+" Aucune conclusion sur la cause.","font-size:12px;color:#385675;margin-top:6px");
  if(m.nature)text(selected,"Nature : "+m.nature,"font-size:12px;color:#425875");
  const more=document.createElement('details');const sum=document.createElement('summary');sum.textContent='Références et autres ventes';more.append(sum);text(more,'Code : '+m.code+' · Parcelle : '+m.parcelle,'font-size:11px;color:#425875');
  if(m.id)text(more,"Identifiant d’acte DVF : "+m.id,"font-size:11px;color:#425875");
  if(m.surface>0)text(more,m.id?"Surface réelle bâtie issue de DVF, distincte de la surface Carrez.":"Surface du référentiel calculé, nature à confirmer.","font-size:11px;color:#425875");
  if(m.id)text(more,"Composition détaillée des lots : non chargée dans ce résultat.","font-size:11px;color:#425875");
  if(ordered.length>1)for(const other of ordered)if(other!==m)more.append(cardSimple(other,group));
  selected.append(more);text(selected,'Valeur globale d’un acte DVF, pas estimation du bien étudié.','font-size:11px;color:#425875;margin-top:6px');
  if(group.marker)group.marker.bringToFront();if(moveMap&&window.CIMMap)window.CIMMap.panTo([group.lat,group.lon],{animate:true});
}
function chooseGroup(group){if(!group?.items?.length)return;const ordered=[...group.items].sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(a.parcelle||" ").localeCompare(String(b.parcelle||" ")));chooseSale(ordered[0],group);}
function cardSimple(m,group){
  const item=document.createElement("button");
  item.type="button";
  item.style.cssText=
    "display:block;width:100%;text-align:left;background:white;color:#172b48;cursor:pointer;margin:5px 0;padding:7px;border:1px solid #d4dfeb;border-radius:5px";
  text(item,(m.numero+" "+m.voie).trim()+" · "+Math.round(m.d)+" m",
    "font-weight:600");
  text(item,(Number(m.value)>0
    ?Math.round(Number(m.value)).toLocaleString("fr-FR")+" € · ":"")+
    price(m.price)+" · "+m.type+
    (Number(m.surface)>0?" · "+m.surface+" m²":""));
  text(item,dateFr(m.date),
    "font-size:11px;color:#637187");
  item.addEventListener("click",()=>chooseSale(m,group));
  return item;
}
const buttons=[];
for(const value of [50,100,250,500,1000,2000]){
  const b=document.createElement("button");
  b.type="button";
  b.textContent=value>=1000?(value/1000)+" km":value+" m";
  b.style.cssText="padding:7px 3px;border:1px solid #abc0dc;border-radius:7px;cursor:pointer;font:12px system-ui";
  b.addEventListener("click",()=>{
    radius=value;
    refreshButtons();
    update();
  });
  controls.append(b);buttons.push([value,b]);
}
function refreshButtons(){
  for(const [v,b] of buttons){
    b.style.background=v===radius?"#0A3A8F":"white";
    b.style.color=v===radius?"white":"#0A3A8F";
    b.setAttribute("aria-pressed",String(v===radius));
  }
}
refreshButtons();

async function update(){
  if(pageLeaving)return;
  const serial=++generation;
  liveController?.abort();liveController=null;
  clear();
  medianBox.replaceChildren();

  if(window.CIMSelectedTerritory&&!(parcelAnchor&&liveRequested)){
    window.CIMNearbyVisibleMatches=0;
    status.textContent="Sélectionnez une adresse.";
    const count=document.getElementById("visibleCount");
    if(count)count.textContent="Vue territoriale";
    return;
  }
  if(!mountMap()){
    status.textContent="Initialisation de la carte…";
    return;
  }
  const data=window.CIMData;
  const external=window.CIMExternalAddress;
  const address=parcelAnchor&&liveRequested?parcelAnchor:(
    external && String(external.key)===String(selectedKey)
  ) ? external :
    data?.addresses?.find(a=>String(a.key)===String(selectedKey));
  if(!address){
    status.textContent="Sélectionne une adresse.";
    return;
  }
  const lon=Number(address.longitude),lat=Number(address.latitude);
  if(!Number.isFinite(lon)||!Number.isFinite(lat)){
    status.textContent="Coordonnées indisponibles.";
    return;
  }
  const enabled=document.getElementById("showSales")?.checked!==false;
  if(!enabled){
    status.textContent="Comparables masqués.";
    return;
  }
  status.textContent="Recherche dans un rayon de "+radius+" m…";
  const type=kind.value;
  function bound(el){return el.value===""?null:Number(el.value);}
  const minS=bound(surfaceMin),maxS=bound(surfaceMax);
  const minP=bound(priceMin),maxP=bound(priceMax);
  const years=period.value==="all"?null:Number(period.value);
  if([minS,maxS,minP,maxP].some(v=>v!==null&&(!Number.isFinite(v)||v<0))||
     (minS!==null&&maxS!==null&&minS>maxS)||
     (minP!==null&&maxP!==null&&minP>maxP)){
    status.textContent="Bornes de surface ou de prix invalides.";
    return;
  }
  try{
    let matches=[],liveResult=null,missingPieceData=false;
    if(liveRequested&&window.CIMDvfLive){
      if(window.CIMDvfLive.unavailable(String(address.code||external?.code||''))){status.textContent='DVF non diffusées dans ce territoire.';return;}
      liveController=new AbortController();
      status.textContent='Qualification des actes DVF dans un rayon de '+radius+' m…';
      liveButton.disabled=true;
      try{liveResult=await window.CIMDvfLive.nearby(lon,lat,radius,years,liveController.signal,msg=>{if(serial===generation)status.textContent=msg;});}finally{if(serial===generation)liveButton.disabled=false;}
      if(serial!==generation)return;
      for(const m of liveResult.matches){
        if(type!=='all'&&type!==m.type)continue;
        if(activePieces.size){const category=m.pieces>=5?'5+':String(m.pieces??'');if(!activePieces.has(category))continue;}
        if(minS!==null&&m.surface<minS||maxS!==null&&m.surface>maxS||minP!==null&&m.value<minP||maxP!==null&&m.value>maxP)continue;
        matches.push(m);
      }
    }else{
    const idx=await getIndex();
    if(serial!==generation||pageLeaving)return;
    const declared=/^(\d{4})-(\d{4})$/.exec(idx.coverage?.periode||"");
    const start=declared&&Number(declared[1])<=Number(declared[2])?Number(declared[1]):null;
    const end=start!==null?Number(declared[2]):null;
    if(years!==null&&end===null)throw Error("Période de l’ancien référentiel inconnue");
    const cutoff=years===null?null:Math.max(start,end-years+1)+"-01-01";
    const upper=end===null?null:end+"-12-31";
    const codes=Object.entries(idx.territories||{})
      .filter(([c,t])=>overlaps(t.bbox,lon,lat,radius))
      .map(([c])=>c);
    if(!codes.length){status.textContent='Ancien référentiel non couvert ici. Chargez les comparables DVF en direct.';return;}
    const sets=await Promise.all(codes.map(load));
    const piecesByCode=activePieces.size
     ?await Promise.all(codes.map(code=>
       loadPiecesAny(code)))
     :codes.map(()=>null);
    missingPieceData=activePieces.size>0&&piecesByCode.some(p=>p===null);
    if(serial!==generation)return;

    for(let i=0;i<sets.length;i++){
      for(let ri=0;ri<sets[i].length;ri++){
        const r=sets[i][ri];
        const nbPieces=piecesByCode[i]?.[ri]??null;
        if(activePieces.size){
         if(!Number.isInteger(nbPieces)||nbPieces<1)continue;
         const category=nbPieces>=5?"5+":String(nbPieces);
         if(!activePieces.has(category))continue;
        }
        const d=distance(lon,lat,Number(r[0]),Number(r[1]));
        const p=Number(r[8]);
        if(d>radius||!Number.isFinite(p)||p<=0)continue;
        const localType=String(r[5]||"");
        if(type!=="all"&&type!==localType)continue;
        const surface=Number(r[6]),sale=Number(r[7]);
        const date=String(r[2]||'');
        if(minS!==null&&(!Number.isFinite(surface)||surface<minS))continue;
        if(maxS!==null&&(!Number.isFinite(surface)||surface>maxS))continue;
        if(minP!==null&&(!Number.isFinite(sale)||sale<=0||sale<minP))continue;
        if(maxP!==null&&(!Number.isFinite(sale)||sale<=0||sale>maxP))continue;
        if(cutoff&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<cutoff||date>upper))continue;
        matches.push({
          lon:Number(r[0]),lat:Number(r[1]),d,price:p,
          date:String(r[2]||""),numero:String(r[3]||""),
          voie:String(r[4]||""),type:localType,
          surface:r[6],value:r[7],parcelle:String(r[9]||""),
          code:codes[i]
        });
      }
    }

    }
    matches.sort((a,b)=>a.d-b.d||b.date.localeCompare(a.date));
    currentMatches=matches;
    const med=quantile(matches.map(m=>m.price),.5);
    const q1=quantile(matches.map(m=>m.price),.25);
    const q3=quantile(matches.map(m=>m.price),.75);
    const groups=new Map();
    for(const m of matches){
      const key=m.parcelle && m.parcelle.trim() ? m.code+"/"+m.parcelle.trim() : m.lon.toFixed(7)+"/"+m.lat.toFixed(7);
      if(!groups.has(key))groups.set(key,{id:key,items:[],lon:m.lon,lat:m.lat});
      groups.get(key).items.push(m);
    }
    visibleGroups=[...groups.values()];
    status.textContent=matches.length+" comparables · "+groups.size+" positions · "+radius+" m"+(liveResult?(liveResult.complete?" · DVF qualifiées en direct":" · recherche partielle"):" · ancien référentiel");
    if(missingPieceData)text(list,"Certaines observations anciennes n’ont pas de nombre de pièces vérifié : elles sont exclues par ce filtre. Les DVF en direct peuvent compléter la recherche.","color:#93521a;font-size:12px");
    if(liveResult&&!liveResult.complete)text(list,"Résultat partiel : "+liveResult.issues.join(" ; ")+". Réduisez le rayon ou la période, ou réessayez.","color:#93521a;font-size:12px");
    const review=renderMarketReview(matches,visibleGroups,type,liveResult);
    for(const g of visibleGroups)g.review=review;
    if(!matches.length)text(list,liveResult&&!liveResult.complete?"Aucun comparable qualifié dans les résultats accessibles.":liveResult?"Aucun comparable qualifié dans ce rayon.":"Aucun comparable dans l’ancien référentiel chargé ; testez les DVF en direct.");
    circle=L.circle([lat,lon],{
      radius,color:"#0A3A8F",weight:2,fillOpacity:.025,
      interactive:false,dashArray:"5 5"
    }).addTo(window.CIMMap);
    for(const g of visibleGroups){
      const value=median(g.items.map(m=>m.price));
      const color=value<q1?"#377eb8":
        value<med?"#55a868":value<=q3?"#e39c37":"#c44e52";
      const marker=L.circleMarker([g.lat,g.lon],{
        radius:7+Math.min(7,Math.sqrt(g.items.length)*1.6),
        color:"#fff",weight:2,fillColor:color,fillOpacity:.95
      }).addTo(layer);
      g.marker=marker;
      marker.on("click",()=>chooseGroup(g));
      if(g.items.length>=1){
        const count=L.marker([g.lat,g.lon],{
          interactive:false,
          icon:L.divIcon({
            className:"cim-comparable-count",
            html:'<span style="display:flex;justify-content:center;align-items:center;width:24px;height:24px;font:bold 11px system-ui;color:#fff;text-shadow:0 1px 2px #222">'+g.items.length+"</span>",
            iconSize:[24,24],iconAnchor:[12,12]
          })
        }).addTo(layer);
      }
    }
    liveLabelsEligible=!!liveResult?.complete;syncPriceLabels();
    for(const m of matches)list.append(reviewCard(m,card(m,!!liveResult),review));
    const count=document.getElementById("visibleCount");
    if(count)count.textContent=matches.length+" comparables à "+radius+" m";
    window.CIMNearbyVisibleMatches=matches.length;
  }catch(e){
    if(serial!==generation||pageLeaving)return;
    console.error("Comparables géographiques",e);
    status.textContent="Chargement impossible : "+e.message+(liveRequested?" · Réessayez ou réduisez le rayon.":" · Essayez les DVF en direct.");
  }
}
function init(){
  if(!document.getElementById("cimNearbyComparables")){
    const left=document.querySelector(".left");
    if(left){const close=left.querySelector(".cim-panel-dismiss");if(close)close.after(panel);else left.prepend(panel);}
  }
  window.CIMMarcheApparent?.mount(panel,selected);
  selectedKey=window.CIMInitialAddressKey??null;
  update();
}
window.addEventListener("cim:territory-selected",()=>{document.body.classList.remove("cim-parcel-comparables-active");
  parcelAnchor=null;++generation;
  selectedKey=null;liveRequested=false;liveController?.abort();periodWrap.style.display="none";
  clear();
  medianBox.replaceChildren();
  status.textContent="Sélectionnez une adresse.";
  window.CIMNearbyVisibleMatches=0;
  const count=document.getElementById("visibleCount");
  if(count)count.textContent="Vue territoriale";
});

window.addEventListener("cim:parcel-requested",e=>{document.body.classList.remove("cim-parcel-comparables-active");++generation;selectedKey=null;liveRequested=false;liveController?.abort();periodWrap.style.display="none";clear();medianBox.replaceChildren();window.CIMNearbyVisibleMatches=0;const p=e.detail;parcelAnchor=p&&Number.isFinite(p.longitude)&&Number.isFinite(p.latitude)?{code:String(p.code||p.idu?.slice(0,5)||''),longitude:p.longitude,latitude:p.latitude,parcel:true}:null;status.textContent="Parcelle sélectionnée. Consultez les ventes ou chargez les comparables autour de la parcelle.";});
window.addEventListener('cim:reset-selection',()=>{document.body.classList.remove('cim-parcel-comparables-active');parcelAnchor=null;selectedKey=null;liveRequested=false;++generation;liveController?.abort();periodWrap.style.display='none';period.value='all';clear();medianBox.replaceChildren();status.textContent='Sélectionnez une adresse.';});
window.addEventListener("cim:parcel-map-selected",()=>{
  selectedGroup=null;
  selected.replaceChildren();
  if(selected.parentElement!==panel)panel.insertBefore(selected,list);
});
window.addEventListener("pagehide",()=>{
 pageLeaving=true;++generation;staticController.abort();liveController?.abort();liveController=null;
 indexPromise=null;cache.clear();allPiecesCache.clear();pieces13205Promise=null;
});
window.addEventListener("pageshow",e=>{
 if(e.persisted){pageLeaving=false;staticController=new AbortController();update();}
});
window.addEventListener("cim:ready",init);
window.addEventListener("cim:address-selected",e=>{document.body.classList.remove("cim-parcel-comparables-active");
  parcelAnchor=null;selectedKey=e.detail?.key??null;liveRequested=false;liveButton.disabled=false;periodWrap.style.display="none";period.value="all";update();
});
for(const control of [kind,period,surfaceMin,surfaceMax,priceMin,priceMax]){
 control.addEventListener("change",update);
}
const legacyType=document.getElementById("typeFilter");
if(legacyType){
 legacyType.value="all";
 legacyType.addEventListener("change",()=>{
  kind.value=["Appartement","Maison"].includes(legacyType.value)
   ?legacyType.value:"all";
  update();
 });
 kind.addEventListener("change",()=>{legacyType.value=kind.value;});
}
document.getElementById("showSales")?.addEventListener("change",update);
if(document.readyState==="loading")
  document.addEventListener("DOMContentLoaded",init,{once:true});
else init();
})();
