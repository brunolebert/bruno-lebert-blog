
(function(){
"use strict";

let registryPromise=null,pageActive=true;
async function loadRegistry(){
 const url="runtime/cadastre-catalogue.v1.json?v=20261231-couverture430";
 try{return await getJSON(url);}
 catch(error){
  if(!pageActive||!(error instanceof TypeError||/^HTTP (?:429|5\d\d) /.test(String(error?.message||""))))throw error;
  await new Promise(resolve=>setTimeout(resolve,350));
  if(!pageActive)throw error;
  return getJSON(url);
 }
}
function getRegistryDocument(){
 if(!registryPromise)registryPromise=loadRegistry().then(data=>{
  if(data.version!==1||!data.units||typeof data.units!=="object"||Array.isArray(data.units))throw Error("Catalogue cadastral invalide");
  const valid=Object.entries(data.units).filter(([code,row])=>{
   const b=row?.bbox;
   return /^(?:[0-9]{5}|2[AB][0-9]{3})$/.test(code)&&(row.index==="cadastre/"+code+"/_index.json"||row.index==="cadastre/"+code+"/index.json")&&Array.isArray(b)&&b.length===4&&b.every(Number.isFinite)&&b[0]>=-180&&b[2]<=180&&b[1]>=-90&&b[3]<=90&&b[0]<=b[2]&&b[1]<=b[3];
  });
  if(!valid.length||valid.length!==Object.keys(data.units).length)throw Error("Entrée de catalogue invalide");
  return data;
 }).catch(error=>{registryPromise=null;throw error;});
 return registryPromise;
}
window.CIMCadastreRegistry={document:getRegistryDocument};
function getRegistry(){return getRegistryDocument().then(data=>Object.entries(data.units));}
const ROOT="runtime/cadastre/";
const indexes=new Map();
const cache=new Map();
const LIMIT=64;

let map=null,layer=null,activeLayer=null;
let generation=0,selected=null,timer=null;
let hadFailure=false;
let visibleParcels=[], pendingAddress=null;
let focusCode=null, liveAbort=null, liveBadge=null;

function intersects(a,b){
 return a[0]<=b[2]&&a[2]>=b[0]&&
        a[1]<=b[3]&&a[3]>=b[1];
}

function getJSON(url){
 return CIM317Fetch(url).then(r=>{
  if(!r.ok)throw Error("HTTP "+r.status+" "+url);
  return r.json();
 });
}

function getIndex(code){
 if(!indexes.has(code)){
  indexes.set(code,getJSON(ROOT+code+"/index.json?v=20261230-compact1").catch(()=>getJSON(ROOT+code+"/_index.json?v=20261230-compact1"))
   .catch(e=>{indexes.delete(code);throw e;}));
 }
 return indexes.get(code);
}

function getShard(code,file){
 const key=code+"/"+file;

 if(cache.has(key)){
  const value=cache.get(key);
  cache.delete(key);
  cache.set(key,value);
  return value;
 }

 const promise=(file.endsWith(".json.gz")?CIM317Fetch(ROOT+key).then(async r=>{
  if(!r.ok)throw Error("HTTP "+r.status+" "+key);
  const bytes=new Uint8Array(await r.arrayBuffer());
  return window.CIMGzip.json(bytes);
 }):getJSON(ROOT+key))
  .catch(e=>{
   if(cache.get(key)===promise)cache.delete(key);
   throw e;
  });

 cache.set(key,promise);

 while(cache.size>LIMIT)
  cache.delete(cache.keys().next().value);

 return promise;
}

function decode(code,shard){
 const fields=shard.fields;
 if(!Array.isArray(fields))throw Error("Champs cadastraux absents");

 const required=[
  "idu","dvf_parcelle_key","center_lon","center_lat",
  "contenance","geometry_geojson",
  "min_lon","max_lon","min_lat","max_lat"
 ];

 for(const field of required)
  if(!fields.includes(field))throw Error("Champ absent "+field);

 return shard.rows.map(row=>{
  const value=name=>row[fields.indexOf(name)];
  const raw=value("geometry_geojson");

  return {
   code,
   idu:String(value("idu")),
   key:String(value("dvf_parcelle_key")),
   longitude:Number(value("center_lon")),
   latitude:Number(value("center_lat")),
   contenance:value("contenance"),
   bbox:[
    Number(value("min_lon")),Number(value("min_lat")),
    Number(value("max_lon")),Number(value("max_lat"))
   ],
   geometry:typeof raw==="string"?JSON.parse(raw):raw
  };
 });
}

function highlight(parcel){
 selected=parcel;
 activeLayer.clearLayers();

 L.geoJSON(parcel.geometry,{
  pane:"cimCadastreSelection",interactive:false,
  style:{
   color:"#FF3B30",weight:4,
   fillColor:"#FF9500",fillOpacity:.18
  }
 }).addTo(activeLayer);
}

function select(parcel){
 highlight(parcel);

 window.dispatchEvent(new CustomEvent(
  "cim:parcel-requested",
  {detail:parcel}
 ));
}

function clearViewportSelection(){
 if(!selected)return;
 activeLayer.clearLayers();
 selected=null;
 window.dispatchEvent(new CustomEvent("cim:parcel-selection-cleared"));
}
let touchSelection=null;
function polygonFor(parcel){
 const polygon=L.geoJSON(parcel.geometry,{pane:"cimCadastreInteractive",style:{color:"#53616b",weight:.8,opacity:.62,fillOpacity:.025}});
 polygon.on("click",event=>{if(event.originalEvent)L.DomEvent.stopPropagation(event.originalEvent);if(touchSelection?.duplicate(parcel.idu,event.originalEvent))return;select(parcel);});
 polygon.cimIDU=parcel.idu;return polygon;
}
function addPolygon(polygon){
 polygon.addTo(layer);polygon.eachLayer(l=>{if(l.getElement?.())l.getElement().dataset.cimIdu=polygon.cimIDU;});
}
function liveStatus(code,state,text){
 if(liveBadge){liveBadge.textContent=text||'';liveBadge.style.display=text?'block':'none';}
 if(code)window.dispatchEvent(new CustomEvent("cim:cadastre-live-status",{detail:{code,state,text}}));
}
function attachPending(){
 if(pendingAddress){const a=pendingAddress;const refs=String(a.parcelles||"").match(/[A-Z0-9]{14}/g)||[];const hits=visibleParcels.filter(p=>refs.includes(p.idu));if(hits.length===1){highlight(hits[0]);pendingAddress=null;}}
}
async function liveFor(serial,registry,bbox,seen){
 const code=focusCode;
 if(!window.CIMCadastreLive?.codeOK(code)||registry.some(([c])=>c===code)){liveStatus(null,'off','');return;}
 if(map.getZoom()<17||!window.CIMCadastreLive.validBounds(bbox)){liveStatus(code,'zoom','Zoomez davantage pour afficher les parcelles IGN.');return;}
 if(!window.AbortController){liveStatus(code,'unavailable','Cadastre en ligne non pris en charge par cet appareil.');return;}
 await new Promise(resolve=>setTimeout(resolve,350));if(serial!==generation||focusCode!==code)return;
 const controller=new AbortController();liveAbort=controller;const timeout=setTimeout(()=>controller.abort(),12000);
 liveStatus(code,'loading','Cadastre IGN : chargement…');
 try{
  const result=await window.CIMCadastreLive.fetchParcels(code,bbox,controller.signal);
  if(serial!==generation||focusCode!==code)return;
  let added=0;
  for(const parcel of result.parcels){if(seen.has(parcel.idu))continue;seen.add(parcel.idu);visibleParcels.push(parcel);addPolygon(polygonFor(parcel));added++;}
  attachPending();if(selected&&seen.has(selected.idu))highlight(selected);
  activeLayer.eachLayer(l=>l.bringToFront?.());
  const state=result.truncated?'partial':added?'ok':'empty';
  const text=result.truncated?added.toLocaleString('fr-FR')+' contours affichés sur '+result.matched.toLocaleString('fr-FR')+' repérés. Zoomez davantage.':added?added.toLocaleString('fr-FR')+' parcelles IGN dans cette vue.':'Aucun contour IGN renvoyé dans cette vue.';
  window.CIMCadastreViewport={...window.CIMCadastreViewport,parcels:visibleParcels.length,liveCount:added,liveMatched:result.matched,liveState:state};
  liveStatus(code,state,text);
 }catch(e){if(serial===generation&&focusCode===code){window.CIMCadastreViewport={...window.CIMCadastreViewport,liveState:'unavailable'};liveStatus(code,'unavailable','Cadastre IGN temporairement indisponible. Réessayez en déplaçant ou zoomant la carte.');}}
 finally{clearTimeout(timeout);if(liveAbort===controller)liveAbort=null;}
}
function viewBounds(){
 const b=map.getBounds();
 return [b.getWest(),b.getSouth(),b.getEast(),b.getNorth()];
}
async function refresh(){
 const serial=++generation;
 if(!pageActive||!map||!layer)return;

 if(map.getZoom()<16){liveStatus(null,"off","");visibleParcels=[];layer.clearLayers();activeLayer.clearLayers();window.CIMCadastreViewport={territories:0,shards:0,parcels:0,failures:0,status:"below-threshold"};return;}
 const next=[];const currentParcels=[];

 const bbox=viewBounds();

 let failures=0,rendered=0,decodedShards=0;

 try{
  const registry=await getRegistry();
  if(serial!==generation)return;
  const codes=registry.filter(([,entry])=>intersects(bbox,entry.bbox)).map(([code])=>code);
  const jobs=[];

  for(const code of codes){
   let index;
   try{
    index=await getIndex(code);
   }catch(error){
    if(serial!==generation)return;
    failures++;
    console.error("Index cadastral indisponible",code,error);
    continue;
   }
   if(serial!==generation)return;

   for(const shard of index.shards)
    if(intersects(bbox,shard.bbox))
     jobs.push([code,shard.file]);
  }

  const seen=new Set();

  for(let offset=0;offset<jobs.length;offset+=6){
   const batch=jobs.slice(offset,offset+6);

   const responses=await Promise.allSettled(
    batch.map(([code,file])=>getShard(code,file))
   );

   if(serial!==generation)return;

   responses.forEach((result,i)=>{
    if(result.status!=="fulfilled"){
     failures++;
     return;
    }

    try{
     const code=batch[i][0];

     const parcels=decode(code,result.value);
     decodedShards++;
     for(const parcel of parcels){
      if(seen.has(parcel.idu))continue;
      if(!intersects(bbox,parcel.bbox))continue;

      seen.add(parcel.idu);

      currentParcels.push(parcel);
      next.push(polygonFor(parcel));
      rendered++;
     }
    }catch(e){
     failures++;
     console.error("Bloc cadastral",e);
    }
   });
  }

  if(serial!==generation)return;

  if(failures&&decodedShards===0&&!(window.CIMCadastreLive?.codeOK(focusCode)&&!registry.some(([c])=>c===focusCode))){
   layer.clearLayers(); activeLayer.clearLayers(); selected=null; visibleParcels=[]; pendingAddress=null;
   hadFailure=true;window.dispatchEvent(new CustomEvent("cim:parcel-data-unavailable"));
   window.CIMCadastreViewport={territories:codes.length,shards:jobs.length,parcels:0,failures,status:"unavailable"};
   return;
  }
  layer.clearLayers();
  for(const polygon of next)addPolygon(polygon);
  visibleParcels=currentParcels;
  attachPending();
  if(selected){activeLayer.clearLayers();if(seen.has(selected.idu))highlight(selected);}
  activeLayer.eachLayer(l=>l.bringToFront?.());

  window.CIMCadastreViewport={
   territories:codes.length,
   shards:jobs.length,
   parcels:rendered,
   failures,status:failures?"partial":codes.length?"ok":"not-provisioned"
  };
  if(hadFailure&&!failures&&codes.length&&decodedShards){hadFailure=false;window.dispatchEvent(new CustomEvent("cim:parcel-data-restored"));}
  await liveFor(serial,registry,bbox,seen);


 }catch(e){
  if(pageActive&&serial===generation){
   layer.clearLayers(); activeLayer.clearLayers(); selected=null; visibleParcels=[]; pendingAddress=null;
   hadFailure=true;window.dispatchEvent(new CustomEvent("cim:parcel-data-unavailable"));
   window.CIMCadastreViewport={territories:0,shards:0,parcels:0,failures:1,status:"catalogue-error"};
   console.error("Catalogue cadastral indisponible",e);
  }
 }
}

function schedule(forceClear=false){
 if(!pageActive)return;
 ++generation;liveAbort?.abort();liveAbort=null;
 liveStatus(null,"off","");
 // Existing contours retain their exact geographic position while the next viewport loads.
 // A territory change or zoom below the cadastral threshold clears them immediately.
 if(layer&&(forceClear===true||map?.getZoom()<16)){layer.clearLayers();visibleParcels=[];}
 if(map&&selected&&(map.getZoom()<16||!intersects(viewBounds(),selected.bbox)))activeLayer.clearLayers();
 window.CIMCadastreViewport={territories:0,shards:0,parcels:0,failures:0,status:"loading"};
 clearTimeout(timer);
 timer=setTimeout(refresh,120);
}

function init(){
 if(map||!window.CIMMap||!window.L)return;

 map=window.CIMMap;
 touchSelection=window.CIMParcelTouch?.install(map.getContainer(),{lookup:id=>visibleParcels.find(p=>p.idu===id),select,zoom:()=>map.getZoom()})||null;
 const ip=map.createPane("cimCadastreInteractive");ip.style.zIndex=430;const sp=map.createPane("cimCadastreSelection");sp.style.zIndex=440;sp.style.pointerEvents="none";
 layer=L.featureGroup().addTo(map);
 activeLayer=L.featureGroup().addTo(map);
 const liveControl=L.control({position:"bottomright"});
 liveControl.onAdd=()=>{liveBadge=L.DomUtil.create("div");liveBadge.id="cimCadastreLiveBadge";liveBadge.setAttribute("role","status");liveBadge.style.cssText="display:none;max-width:210px;background:white;color:#18385b;border:1px solid #cbd5e1;border-radius:7px;padding:6px 9px;font:600 11px/1.35 system-ui";return liveBadge;};liveControl.addTo(map);


 map.on("moveend zoomend",schedule);

 window.CIMCadastreMarseille={
  refresh:schedule,
  visible(){return visibleParcels.slice();},
  highlight,
  clearSelection(){
   selected=null;
   activeLayer.clearLayers();
  },
  getSelection(){return selected;}
 };

 schedule();
}

window.addEventListener("cim:address-selected",e=>{pendingAddress=e.detail?.address||null;const next=String(pendingAddress?.code||""),changed=next!==focusCode;focusCode=next;if(activeLayer){activeLayer.clearLayers();selected=null;}if(map)schedule(changed);});
window.addEventListener("cim:territory-selected",e=>{focusCode=String(e.detail?.territory?.code||"");pendingAddress=null;selected=null;if(activeLayer)activeLayer.clearLayers();if(map)schedule(true);});
window.addEventListener("cim:reset-selection",()=>{focusCode=null;pendingAddress=null;selected=null;if(activeLayer)activeLayer.clearLayers();liveAbort?.abort();liveStatus(null,"off","");if(map)schedule(true);});
window.addEventListener("cim:parcel-requested",e=>{if(e.detail?.code)focusCode=String(e.detail.code);});
window.addEventListener("pagehide",()=>{pageActive=false;++generation;clearTimeout(timer);liveAbort?.abort();liveAbort=null;});
window.addEventListener("pageshow",event=>{if(event.persisted){pageActive=true;if(map)schedule();}});
window.addEventListener("cim:ready",init);

if(document.readyState==="loading")
 document.addEventListener("DOMContentLoaded",init,{once:true});
else init();

})();

