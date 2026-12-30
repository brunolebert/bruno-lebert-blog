
(function(){
"use strict";

let registryPromise=null;
function getRegistry(){
 if(!registryPromise)registryPromise=getJSON("runtime/cadastre-catalogue.v1.json?v=20261230-tourisme-anchor").then(data=>{
  if(data.version!==1||!data.units||typeof data.units!=="object"||Array.isArray(data.units))throw Error("Catalogue cadastral invalide");
  const valid=Object.entries(data.units).filter(([code,row])=>{
   const b=row?.bbox;
   return /^(?:[0-9]{5}|2[AB][0-9]{3})$/.test(code)&&row.index==="cadastre/"+code+"/_index.json"&&Array.isArray(b)&&b.length===4&&b.every(Number.isFinite)&&b[0]>=-180&&b[2]<=180&&b[1]>=-90&&b[3]<=90&&b[0]<=b[2]&&b[1]<=b[3];
  });
  if(!valid.length||valid.length!==Object.keys(data.units).length)throw Error("Entrée de catalogue invalide");
  return valid;
 }).catch(error=>{registryPromise=null;throw error;});
 return registryPromise;
}
const ROOT="runtime/cadastre/";
const indexes=new Map();
const cache=new Map();
const LIMIT=64;

let map=null,layer=null,activeLayer=null;
let generation=0,selected=null,timer=null;
let hadFailure=false;
let visibleParcels=[], pendingAddress=null;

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
  if(bytes[0]===31&&bytes[1]===139){
   if(typeof DecompressionStream!=="function")throw Error("Décompression gzip non disponible");
   return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
  }
  return JSON.parse(new TextDecoder().decode(bytes));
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
function viewBounds(){
 const b=map.getBounds();
 return [b.getWest(),b.getSouth(),b.getEast(),b.getNorth()];
}
async function refresh(){
 const serial=++generation;
 if(!map||!layer)return;

 if(map.getZoom()<16){visibleParcels=[];layer.clearLayers();activeLayer.clearLayers();window.CIMCadastreViewport={territories:0,shards:0,parcels:0,failures:0,status:"below-threshold"};return;}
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
      const polygon=L.geoJSON(parcel.geometry,{pane:"cimCadastreInteractive",
       style:{
        color:"#53616b",weight:.8,
        opacity:.62,fillOpacity:.025
       }
      });

      polygon.on("click",event=>{
       if(event.originalEvent)
        L.DomEvent.stopPropagation(event.originalEvent);

       select(parcel);
      });

      polygon.cimIDU=parcel.idu;next.push(polygon);
      rendered++;
     }
    }catch(e){
     failures++;
     console.error("Bloc cadastral",e);
    }
   });
  }

  if(serial!==generation)return;

  if(failures&&decodedShards===0){
   layer.clearLayers(); activeLayer.clearLayers(); selected=null; visibleParcels=[]; pendingAddress=null;
   hadFailure=true;window.dispatchEvent(new CustomEvent("cim:parcel-data-unavailable"));
   window.CIMCadastreViewport={territories:codes.length,shards:jobs.length,parcels:0,failures,status:"unavailable"};
   return;
  }
  layer.clearLayers();
  for(const polygon of next){polygon.addTo(layer);polygon.eachLayer(l=>{if(l.getElement?.())l.getElement().dataset.cimIdu=polygon.cimIDU;});}
  visibleParcels=currentParcels;
  if(pendingAddress){const a=pendingAddress;const refs=String(a.parcelles||"").match(/[A-Z0-9]{14}/g)||[];const hits=visibleParcels.filter(p=>refs.includes(p.idu));if(hits.length===1){highlight(hits[0]);pendingAddress=null;}}
  if(selected){activeLayer.clearLayers();if(seen.has(selected.idu))highlight(selected);}
  activeLayer.eachLayer(l=>l.bringToFront?.());

  window.CIMCadastreViewport={
   territories:codes.length,
   shards:jobs.length,
   parcels:rendered,
   failures,status:failures?"partial":codes.length?"ok":"not-provisioned"
  };
  if(hadFailure&&!failures&&codes.length&&decodedShards){hadFailure=false;window.dispatchEvent(new CustomEvent("cim:parcel-data-restored"));}


 }catch(e){
  if(serial===generation){
   layer.clearLayers(); activeLayer.clearLayers(); selected=null; visibleParcels=[]; pendingAddress=null;
   hadFailure=true;window.dispatchEvent(new CustomEvent("cim:parcel-data-unavailable"));
   window.CIMCadastreViewport={territories:0,shards:0,parcels:0,failures:1,status:"catalogue-error"};
   console.error("Catalogue cadastral indisponible",e);
  }
 }
}

function schedule(){
 ++generation;
 if(layer)layer.clearLayers();
 if(map&&selected&&(map.getZoom()<16||!intersects(viewBounds(),selected.bbox)))activeLayer.clearLayers();
 window.CIMCadastreViewport={territories:0,shards:0,parcels:0,failures:0,status:"loading"};
 clearTimeout(timer);
 timer=setTimeout(refresh,120);
}

function init(){
 if(map||!window.CIMMap||!window.L)return;

 map=window.CIMMap;
 const ip=map.createPane("cimCadastreInteractive");ip.style.zIndex=430;const sp=map.createPane("cimCadastreSelection");sp.style.zIndex=440;sp.style.pointerEvents="none";
 layer=L.featureGroup().addTo(map);
 activeLayer=L.featureGroup().addTo(map);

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

window.addEventListener("cim:address-selected",e=>{pendingAddress=e.detail?.address||null;if(activeLayer){activeLayer.clearLayers();selected=null;}if(map)schedule();});
window.addEventListener("cim:territory-selected",()=>{pendingAddress=null;selected=null;if(activeLayer)activeLayer.clearLayers();});
window.addEventListener("cim:ready",init);

if(document.readyState==="loading")
 document.addEventListener("DOMContentLoaded",init,{once:true});
else init();

})();
