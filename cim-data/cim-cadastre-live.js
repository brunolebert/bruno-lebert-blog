(()=>{
'use strict';
const SERVICE='https://data.geopf.fr/wfs/ows',TYPE='CADASTRALPARCELS.PARCELLAIRE_EXPRESS:parcelle',MAX=1200,MAX_BYTES=8_000_000;
const codeOK=c=>/^(?:[0-9]{5}|2[AB][0-9]{3})$/.test(String(c))&&!['75056','69123','13055'].includes(String(c));
const idOK=(id,code)=>typeof id==='string'&&id.startsWith(code)&&/^[A-Z0-9]{14}$/.test(id);
function validBounds(b){return Array.isArray(b)&&b.length===4&&b.every(Number.isFinite)&&b[0]>=-180&&b[2]<=180&&b[1]>=-90&&b[3]<=90&&b[0]<b[2]&&b[1]<b[3]&&b[2]-b[0]<=.018&&b[3]-b[1]<=.012;}
function urlFor(code,b){
 if(!codeOK(code)||!validBounds(b))throw Error('Emprise cadastrale hors limite');
 const url=new URL(SERVICE);for(const [k,v] of Object.entries({SERVICE:'WFS',VERSION:'2.0.0',REQUEST:'GetFeature',TYPENAMES:TYPE,OUTPUTFORMAT:'application/json',SRSNAME:'EPSG:4326',COUNT:String(MAX),PROPERTYNAME:'idu,code_insee,contenance,geom',CQL_FILTER:"code_insee='"+code+"' AND BBOX(geom,"+b.map(x=>x.toFixed(7)).join(',')+",'EPSG:4326')"}))url.searchParams.set(k,v);
 return url;
}
function geometryBounds(g){
 if(!g||!['Polygon','MultiPolygon'].includes(g.type)||!Array.isArray(g.coordinates))throw Error('Géométrie inconnue');
 let minx=Infinity,miny=Infinity,maxx=-Infinity,maxy=-Infinity,n=0;const walk=a=>{if(!Array.isArray(a))throw Error('Coordonnées invalides');if(a.length>=2&&typeof a[0]==='number'){
  const [x,y]=a;if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>180||Math.abs(y)>90)throw Error('Coordonnées invalides');
  minx=Math.min(minx,x);miny=Math.min(miny,y);maxx=Math.max(maxx,x);maxy=Math.max(maxy,y);if(++n>25000)throw Error('Contour trop complexe');
 }else a.forEach(walk);};walk(g.coordinates);if(n<4||minx===maxx||miny===maxy)throw Error('Contour vide');return [minx,miny,maxx,maxy];
}
const intersect=(a,b)=>a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1];
function interiorPoint(g){
 const polys=g.type==='Polygon'?[g.coordinates]:g.coordinates;let best=null;
 for(const poly of polys){
  if(!Array.isArray(poly)||!poly.length)throw Error('Polygone vide');
  const box=geometryBounds({type:'Polygon',coordinates:poly});
  for(const ring of poly)if(ring.length<4||ring[0][0]!==ring[ring.length-1][0]||ring[0][1]!==ring[ring.length-1][1])throw Error('Anneau non fermé');
  for(const fraction of [.5,.25,.75,.125,.875,.375,.625,.314159,.618034]){
   const y=box[1]+(box[3]-box[1])*fraction,eps=(box[3]-box[1])*1e-8;if(poly.some(r=>r.some(v=>Math.abs(v[1]-y)<=eps)))continue;const xs=[];
   for(const ring of poly)for(let i=1;i<ring.length;i++){const a=ring[i-1],b=ring[i];if((a[1]>y)!==(b[1]>y))xs.push(a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]));}
   xs.sort((a,b)=>a-b);for(let i=0;i+1<xs.length;i+=2){const width=xs[i+1]-xs[i];if(width>0&&(!best||width>best.width))best={point:[(xs[i]+xs[i+1])/2,y],width};}
  }
 }
 if(!best)throw Error('Point intérieur non identifié');return best.point;
}
function decode(d,code,b){
 if(!codeOK(code)||!validBounds(b)||d?.type!=='FeatureCollection'||!Array.isArray(d.features)||d.features.length>MAX||d.numberReturned!==d.features.length||!Number.isInteger(d.numberMatched)||d.numberMatched<d.numberReturned)throw Error('Réponse cadastrale incomplète ou invalide');
 const seen=new Set(),parcels=[];let outside=0;
 for(const f of d.features){
  const p=f?.properties;if(p?.code_insee!==code||!idOK(p.idu,code)||seen.has(p.idu))throw Error('Référence cadastrale hors territoire ou dupliquée');seen.add(p.idu);
  const g=f.geometry,box=geometryBounds(g);if(!intersect(box,b)){const margin=.0001;if(!intersect(box,[b[0]-margin,b[1]-margin,b[2]+margin,b[3]+margin]))throw Error('Contour hors emprise');outside++;continue;}
  const area=Number.isInteger(p.contenance)&&p.contenance>0?p.contenance:null;
  const point=interiorPoint(g);
  parcels.push({code,idu:p.idu,longitude:point[0],latitude:point[1],contenance:area,bbox:box,geometry:g,source:'IGN – Parcellaire Express (PCI), service en ligne',reference:'point intérieur indicatif de la parcelle'});
 }
 return {parcels,matched:d.numberMatched,outside,truncated:d.numberMatched>d.numberReturned};
}
if(typeof module!=='undefined'&&module.exports){module.exports={codeOK,validBounds,urlFor,decode,geometryBounds,interiorPoint};return;}
const cache=new Map();
async function fetchParcels(code,b,signal){
 const url=urlFor(code,b),key=url.toString(),old=cache.get(key);if(old&&Date.now()-old.time<300000)return old.result;
 const response=await fetch(url,{signal,credentials:'omit'});if(!response.ok)throw Error('Cadastre IGN HTTP '+response.status);
 if(Number(response.headers.get('content-length'))>MAX_BYTES)throw Error('Réponse cadastrale trop volumineuse');
 const reader=response.body?.getReader();let raw;
 if(reader){
  let bytes=0;const chunks=[];for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>MAX_BYTES){await reader.cancel();throw Error('Réponse cadastrale trop volumineuse');}chunks.push(value);}
  raw=new TextDecoder().decode(new Uint8Array(await new Blob(chunks).arrayBuffer()));
 }else{raw=await response.text();if(raw.length>MAX_BYTES)throw Error('Réponse cadastrale trop volumineuse');}
 const result=decode(JSON.parse(raw),code,b);cache.set(key,{time:Date.now(),result});while(cache.size>6)cache.delete(cache.keys().next().value);return result;
}
window.CIMCadastreLive={codeOK,validBounds,fetchParcels};
})();
