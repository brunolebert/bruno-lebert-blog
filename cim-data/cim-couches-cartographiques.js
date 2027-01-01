(()=>{
"use strict";
const ROOT="runtime/qpv/";
const SPATIAL_INDEX="cim-index-spatial.json";
const ID="cimLayersManager";
let layer=null;
let loading=null;
let generation=0;
let active=false;
let indexPromise=null;
const fileCache=new Map();

function ready(){
  return Boolean(window.CIMMap&&window.L);
}

function intersects(a,b){
  return a[0]<=b[2]&&a[2]>=b[0]&&
         a[1]<=b[3]&&a[3]>=b[1];
}

function viewport(){
  const bounds=window.CIMMap.getBounds();
  return [
    bounds.getWest(),bounds.getSouth(),
    bounds.getEast(),bounds.getNorth()
  ];
}

function getIndex(){
  if(!indexPromise){
    indexPromise=fetch(ROOT+SPATIAL_INDEX+"?v=20261231-qpv-gzip1").then(response=>{
      if(!response.ok)throw Error("Index QPV indisponible");
      return response.json();
    }).catch(error=>{
      indexPromise=null;
      throw error;
    });
  }
  return indexPromise;
}

function getFile(file){
  if(!/^part-[0-9]+\.json(?:\.gz)?$/.test(file))
    return Promise.reject(Error("Fichier QPV invalide"));
  if(!fileCache.has(file)){
    const promise=fetch(ROOT+file+"?v=20261231-qpv-gzip1").then(async response=>{
      if(!response.ok)throw Error("Fichier QPV indisponible");
      return file.endsWith(".gz")?window.CIMGzip.json(new Uint8Array(await response.arrayBuffer())):response.json();
    }).catch(error=>{
      fileCache.delete(file);
      throw error;
    });
    fileCache.set(file,promise);
  }
  return fileCache.get(file);
}

async function load(area=viewport()){
  const manifest=await getIndex();
  if(!Array.isArray(manifest.files)||!Number.isInteger(manifest.count)||manifest.count<=0||
     manifest.files.some(item=>!/^part-[0-9]+\.json(?:\.gz)?$/.test(item.file)||!Array.isArray(item.bounds)||item.bounds.length!==4||!item.bounds.every(Number.isFinite)||!Number.isInteger(item.count)||item.count<=0)||
     manifest.files.reduce((sum,item)=>sum+item.count,0)!==manifest.count)
    throw Error("Index QPV invalide");

  const selected=manifest.files.filter(item=>
    intersects(item.bounds,area)
  );
  const parts=await Promise.all(
    selected.map(item=>getFile(item.file))
  );

  const collection=[];
  const seen=new Set();

  for(const [partIndex,obj] of parts.entries()){
    if(!Array.isArray(obj.rows)||obj.rows.length!==selected[partIndex].count)throw Error("Fichier QPV incomplet");
    const fields=obj.fields||[];
    const code=fields.indexOf("code_qp");
    const name=fields.indexOf("nom_qp");
    const geom=fields.indexOf("geometry_geojson");
    const west=fields.indexOf("min_lon");
    const south=fields.indexOf("min_lat");
    const east=fields.indexOf("max_lon");
    const north=fields.indexOf("max_lat");

    if([code,name,geom,west,south,east,north].some(i=>i<0))
      throw Error("Schéma QPV incomplet");

    for(const row of obj.rows||[]){
      const bounds=[
        Number(row[west]),Number(row[south]),
        Number(row[east]),Number(row[north])
      ];
      if(!bounds.every(Number.isFinite))throw Error("Limites QPV invalides");
      if(!intersects(bounds,area))continue;
      if(!row[geom])throw Error("Contour QPV absent");

      const geometry=typeof row[geom]==="string"
        ?JSON.parse(row[geom]):row[geom];
      if(!geometry||!["Polygon","MultiPolygon"].includes(geometry.type))
        throw Error("Contour QPV invalide");

      const key=String(row[code])+"|"+JSON.stringify(geometry);
      if(seen.has(key))continue;
      seen.add(key);

      collection.push({
        type:"Feature",
        geometry,
        properties:{
          code:String(row[code]??""),
          name:String(row[name]??"")
        }
      });
    }
  }
  return collection;
}

// Calcul local en mètres, adapté à une recherche de voisinage (3 km maximum).
// L'appartenance concerne le point de référence, non la parcelle entière.
const metresPerDegree=Math.PI*6371008.8/180;
function metricPoint(p,origin){
  return [(p[0]-origin[0])*metresPerDegree*Math.cos(origin[1]*Math.PI/180),
          (p[1]-origin[1])*metresPerDegree];
}
function segmentDistance(a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy;
  const t=l?Math.max(0,Math.min(1,-(a[0]*dx+a[1]*dy)/l)):0;
  return Math.hypot(a[0]+t*dx,a[1]+t*dy);
}
function ringMetric(ring,point){
  if(!Array.isArray(ring)||ring.length<4)throw Error("Contour QPV invalide");
  const vertices=ring.map(p=>{
    if(!Array.isArray(p)||p.length<2||!p.slice(0,2).every(Number.isFinite))throw Error("Coordonnées QPV invalides");
    return metricPoint(p,point);
  });
  let inside=false,dist=Infinity;
  for(let i=0,j=vertices.length-1;i<vertices.length;j=i++){
    const a=vertices[j],b=vertices[i];dist=Math.min(dist,segmentDistance(a,b));
    if((a[1]>0)!==(b[1]>0)&&a[0]+(b[0]-a[0])*(-a[1])/(b[1]-a[1])>0)inside=!inside;
  }
  return {inside,dist};
}
function geometryMetric(g,point){
  const polys=g.type==="Polygon"?[g.coordinates]:g.type==="MultiPolygon"?g.coordinates:null;
  if(!Array.isArray(polys)||!polys.length)throw Error("Géométrie QPV invalide");
  let dist=Infinity,inside=false;
  for(const polygon of polys){
    if(!Array.isArray(polygon)||!polygon.length)throw Error("Polygone QPV invalide");
    const rings=polygon.map(r=>ringMetric(r,point));
    dist=Math.min(dist,...rings.map(r=>r.dist));
    if(rings[0].inside&&!rings.slice(1).some(r=>r.inside))inside=true;
  }
  return {inside,boundary:dist<=1,metres:inside?0:dist};
}
function searchBounds(point,radius){
  if(!Array.isArray(point)||point.length!==2||!point.every(Number.isFinite)||Math.abs(point[0])>180||Math.abs(point[1])>=85||!Number.isFinite(radius)||radius<=0||radius>3000)throw Error("Point ou rayon QPV invalide");
  const dy=(radius+10)/metresPerDegree,dx=(radius+10)/(metresPerDegree*Math.cos((Math.abs(point[1])+dy)*Math.PI/180));
  return [point[0]-dx,point[1]-dy,point[0]+dx,point[1]+dy];
}
function rankNearby(features,point,radius){
  const rows=[];
  for(const f of features){
    const metric=geometryMetric(f.geometry,point);
    if(metric.metres<=radius)rows.push({...metric,code:f.properties.code,name:f.properties.name});
  }
  return rows.sort((a,b)=>a.metres-b.metres||Number(b.inside)-Number(a.inside)||a.code.localeCompare(b.code));
}
if(typeof module!=="undefined"&&module.exports){module.exports={geometryMetric,searchBounds,rankNearby};return;}
async function nearby(point,radius=3000){
  return rankNearby(await load(searchBounds(point,radius)),point,radius);
}
window.CIMQpv={nearby};
window.CIMGeometry={polygonMetric:geometryMetric,searchBounds};

function makeLayer(features){
  return window.L.geoJSON({
    type:"FeatureCollection",features
  },{
    style:{
      color:"#b45309",
      weight:2,
      fillColor:"#f59e0b",
      fillOpacity:0.19
    },
    onEachFeature(feature,polygon){
      const p=feature.properties||{};
      const node=document.createElement("div");
      const title=document.createElement("strong");
      title.textContent=p.name||"Quartier prioritaire";
      const code=document.createElement("div");
      code.textContent="Code QPV : "+(p.code||"non renseigné");
      node.append(title,code);
      polygon.bindPopup(node);
    }
  });
}

async function refresh(status){
  if(!active)return;
  const current=++generation;
  status.textContent="Actualisation QPV…";
  try{
    const features=await load();
    if(!active||current!==generation)return;

    const next=makeLayer(features);
    if(layer&&window.CIMMap.hasLayer(layer))
      window.CIMMap.removeLayer(layer);
    layer=next;
    layer.addTo(window.CIMMap);
    status.textContent=features.length+" périmètres affichés";
  }catch(error){
    if(current!==generation||!active)return;
    status.textContent="Actualisation indisponible";
    console.error("CIM QPV",error);
  }
}

function control(){
  if(document.getElementById(ID))return;
  const map=window.CIMMap;
  if(!map)return;

  const container=document.createElement("div");
  container.id=ID;
  container.style.cssText="position:relative;font:13px system-ui,sans-serif";

  const button=document.createElement("button");
  button.type="button";
  button.textContent="☷ Couches ▾";
  button.setAttribute("aria-expanded","false");
  button.setAttribute("aria-controls","cimLayersMenu");
  button.style.cssText="background:white;color:#17365d;border:1px solid #cbd5e1;border-radius:8px;padding:8px 11px;font:600 13px system-ui;box-shadow:0 2px 8px #0002;cursor:pointer";

  const menu=document.createElement("div");
  menu.id="cimLayersMenu";
  menu.hidden=true;
  menu.style.cssText="position:absolute;top:calc(100% + 5px);left:0;width:235px;max-width:calc(100vw - 40px);background:white;color:#1e293b;border:1px solid #cbd5e1;border-radius:9px;padding:12px;box-shadow:0 5px 20px #0003;box-sizing:border-box;z-index:1000;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;max-height:200px";

  const heading=document.createElement("strong");
  heading.textContent="Couches cartographiques";
  heading.style.cssText="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;margin-bottom:10px";
  const close=document.createElement("button");close.type="button";close.textContent="Fermer les couches";close.style.cssText="float:right;padding:4px 7px;border:1px solid #cbd5e1;border-radius:6px;background:#edf5fb;color:#17365d;font-size:11px;cursor:pointer";close.addEventListener("click",()=>{setOpen(false);button.focus();});heading.style.cssText+=";position:sticky;top:-12px;background:#fff;z-index:20;min-height:28px;padding:4px 0 7px;border-bottom:1px solid #d5e0eb";heading.append(close);
  const more=document.createElement("button");more.type="button";more.id="cimLayersMore";more.hidden=true;more.textContent="Voir les autres couches ↓";more.style.cssText="flex-basis:100%;width:100%;min-height:34px;padding:5px 8px;border:1px solid #b9cddd;border-radius:6px;background:#f0f7ff;color:#174e83;font:600 12px system-ui;cursor:pointer;text-align:center";
  heading.append(more);menu.append(heading);
  function updateScroll(){
    if(menu.hidden)return;
    const max=Math.max(0,menu.scrollHeight-menu.clientHeight),atBottom=menu.scrollTop>=max-4;
    more.hidden=max<6;const label=atBottom?"Remonter les couches ↑":"Voir les autres couches ↓";
    if(more.textContent!==label)more.textContent=label;
  }
  more.addEventListener("click",()=>{const max=menu.scrollHeight-menu.clientHeight;menu.scrollTop=menu.scrollTop>=max-4?0:Math.min(max,menu.scrollTop+Math.max(80,menu.clientHeight-heading.offsetHeight-16));updateScroll();});
  menu.addEventListener("scroll",updateScroll,{passive:true});menu.addEventListener("toggle",()=>requestAnimationFrame(updateScroll),true);
  if(typeof MutationObserver==="function")new MutationObserver(()=>requestAnimationFrame(updateScroll)).observe(menu,{childList:true,subtree:true});

  const label=document.createElement("label");
  label.style.cssText="display:flex;align-items:center;gap:9px;cursor:pointer;line-height:1.4";

  const checkbox=document.createElement("input");
  checkbox.type="checkbox";
  checkbox.style.cssText="flex:none;width:16px;height:16px";
  checkbox.setAttribute("aria-label","Afficher les quartiers prioritaires QPV");

  const text=document.createElement("span");
  text.textContent="Quartiers prioritaires (QPV)";
  label.append(checkbox,text);
  menu.append(label);

  const status=document.createElement("div");
  status.style.cssText="font-size:11px;color:#64748b;margin-top:9px";
  status.textContent="Couche désactivée";
  menu.append(status);

  container.append(button,menu);

  const narrowMenu=()=>matchMedia("(max-width:760px), (max-height:500px) and (orientation:landscape)").matches;
  function fitMenu(){
    const mobile=narrowMenu();
    if(menu.parentNode!==document.body)document.body.append(menu);
    if(menu.hidden)return;
    const mapBox=map.getContainer().getBoundingClientRect(),trigger=button.getBoundingClientRect(),vv=window.visualViewport;
    const vTop=vv?.offsetTop||0,vLeft=vv?.offsetLeft||0,vBottom=vTop+(vv?.height||window.innerHeight),vRight=vLeft+(vv?.width||window.innerWidth);
    const attr=map.getContainer().querySelector(".leaflet-control-attribution");
    let bottom=Math.min(mapBox.bottom-(attr?.getBoundingClientRect().height||0)-6,vBottom-6);
    let floor=Math.max(mapBox.top+6,vTop+6);
    if(bottom-floor<100){floor=vTop+6;bottom=vBottom-6;}
    const prefer=Math.max(floor,trigger.bottom+5);
    const top=bottom-prefer>=145?prefer:floor;
    const left=Math.max(vLeft+6,Math.min(trigger.left,vRight-106));
    const maxRight=Math.max(left+1,Math.min(mapBox.right-6,vRight-6));
    const width=Math.min(mobile?340:320,Math.max(1,maxRight-left));
    Object.assign(menu.style,{position:"fixed",top:top+"px",left:left+"px",width:width+"px",maxWidth:"none",maxHeight:Math.max(1,Math.floor(bottom-top))+"px",zIndex:"3500",overflowX:"hidden",scrollbarGutter:"stable"});
    menu.classList.toggle("cim-touch-layer-sheet",mobile);
    updateScroll();requestAnimationFrame(updateScroll);
  }
  function setOpen(open){
    menu.hidden=!open;
    if(open){menu.scrollTop=0;fitMenu();requestAnimationFrame(fitMenu);}
    button.setAttribute("aria-expanded",String(open));
    button.textContent=open?"☷ Couches ▴":"☷ Couches ▾";
  }

  button.addEventListener("click",()=>setOpen(menu.hidden));
  document.addEventListener("pointerdown",event=>{
    if(!container.contains(event.target)&&!menu.contains(event.target))setOpen(false);
  });
  const escapeMenu=event=>{
    if(event.key==="Escape"){
      setOpen(false);
      button.focus();
    }
  };
  container.addEventListener("keydown",escapeMenu);
  menu.addEventListener("keydown",escapeMenu);

  const leafletControl=window.L.control({position:"topleft"});
  leafletControl.onAdd=()=>container;
  leafletControl.addTo(map);
  map.on("resize",fitMenu);
  window.addEventListener("resize",fitMenu);
  window.visualViewport?.addEventListener("resize",fitMenu);
  window.visualViewport?.addEventListener("scroll",fitMenu);
  if(typeof ResizeObserver==="function")new ResizeObserver(fitMenu).observe(map.getContainer());
  window.L.DomEvent.disableClickPropagation(container);
  window.L.DomEvent.disableScrollPropagation(container);
  window.L.DomEvent.disableClickPropagation(menu);
  window.L.DomEvent.disableScrollPropagation(menu);

  checkbox.addEventListener("change",()=>{
    active=checkbox.checked;
    if(!active){
      generation++;
      if(layer&&map.hasLayer(layer))map.removeLayer(layer);
      status.textContent="Couche désactivée";
      return;
    }
    refresh(status);
  });

  map.on("moveend",()=>{
    if(active)refresh(status);
  });
}

function init(){
  if(ready())control();
}
window.addEventListener("cim:ready",init);
if(document.readyState==="loading")
  document.addEventListener("DOMContentLoaded",init,{once:true});
else
  init();
})();

