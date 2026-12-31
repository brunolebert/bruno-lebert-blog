(()=>{
'use strict';
const root='bpe/',version='20261231-bpe-national1',maxCachedGroups=8;
let catalogue,fallback;const cache=new Map();
const intersects=(a,b)=>a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1];
function pick(group,code,bounds,active,types){
 const items=group.territoires?.[code];if(!Array.isArray(items))throw Error('Dossier BPE absent');
 return items.filter(r=>active.has(types[r[0]]?.category)&&Number.isFinite(r[1])&&Number.isFinite(r[2])&&r[1]>=bounds[0]&&r[1]<=bounds[2]&&r[2]>=bounds[1]&&r[2]<=bounds[3]).map(r=>({type:r[0],lon:r[1],lat:r[2],name:r[3]||'',label:types[r[0]].label,category:types[r[0]].category,code}));
}
const nearbyTypes=[
 ['Alimentation',['B104','B105','B201','B202']],
 ['Boulangerie',['B207']],
 ['Pharmacie',['D307']],
 ['Médecin généraliste',['D265']],
 ['École maternelle ou primaire',['C107','C108','C109']],
 ['Collège',['C201']],
 ['Mairie / France Services',['A128','A129']],
 ['Poste',['A206','A207','A208']],
 ['Gare ferroviaire',['E107','E108','E109']]
];
const rad=x=>x*Math.PI/180;
function distanceM(a,b){
 const h=Math.sin(rad(b[1]-a[1])/2)**2+Math.cos(rad(a[1]))*Math.cos(rad(b[1]))*Math.sin(rad(b[0]-a[0])/2)**2;
 return 6371008.8*2*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));
}
function nearestByType(points,point,radius){
 const lookup=new Map(nearbyTypes.flatMap(([label,types])=>types.map(t=>[t,label]))),best=new Map();
 for(const p of points){
  const label=lookup.get(p.type);if(!label)continue;
  const metres=distanceM(point,[p.lon,p.lat]);if(metres>radius)continue;
  const prev=best.get(label);
  if(!prev||metres<prev.metres)best.set(label,{...p,metres});
 }
 return nearbyTypes.map(([label])=>({label,point:best.get(label)||null}));
}
function radiusBounds(point,radius){
 if(!Array.isArray(point)||point.length!==2||!point.every(Number.isFinite)||Math.abs(point[0])>180||Math.abs(point[1])>=85||![500,1000,3000].includes(radius))throw Error('Point ou rayon invalide');
 const dy=radius/110000,dx=dy/Math.cos(rad(Math.abs(point[1])+dy));
 return [point[0]-dx,point[1]-dy,point[0]+dx,point[1]+dy];
}
function validBounds(b){return Array.isArray(b)&&b.length===4&&b.every(Number.isFinite)&&b[0]>=-180&&b[2]<=180&&b[1]>=-90&&b[3]<=90&&b[0]<=b[2]&&b[1]<=b[3];}
function smallBounds(b,proximity=false){return validBounds(b)&&(b[2]-b[0])<=(proximity ? .7 : .15)&&(b[3]-b[1])<=.15;}
function selectGroups(index,bounds){
 if(!validBounds(bounds))throw Error('Emprise BPE invalide');
 if(index?.schema!=='cim-bpe-index-2'||!index.groups||!index.types||!index.by_category)throw Error('Index BPE invalide');
 const result=[];
 for(const [file,m] of Object.entries(index.groups)){
  if(!/^(?:[0-9]{2,3}|2A|2B)-[0-9]{2}\.json\.gz$/.test(file)||!validBounds(m.bbox)||!/^([a-f0-9]{64})$/.test(m.sha256)||!Number.isInteger(m.territories)||m.territories<1)throw Error('Lot spatial BPE invalide');
  if(intersects(m.bbox,bounds))result.push([file,m]);
 }
 return result;
}
function groupPoints(group,meta,index,bounds,active){
 if(group.schema!=='cim-bpe-group-1'||group.edition!==index.edition||!group.meta||Object.keys(group.meta).length!==meta.territories||Object.keys(group.territoires||{}).length!==meta.territories) throw Error('Lot BPE incohérent');
 const out=[];let covered=0;
 for(const [code,m] of Object.entries(group.meta)){
  if(!validBounds(m.bbox)||!Array.isArray(group.territoires[code])||group.territoires[code].length!==m.count)throw Error('Référentiel BPE incohérent');
  if(!intersects(m.bbox,bounds))continue;covered++;out.push(...pick(group,code,bounds,active,index.types));
 }
 return {out,covered};
}
if(typeof module!=='undefined'&&module.exports){module.exports={intersects,pick,distanceM,nearestByType,radiusBounds,validBounds,smallBounds,selectGroups,groupPoints};return;}
async function loadFallback(){
 if(typeof window.fflate?.gunzipSync==='function')return window.fflate;
 if(!fallback)fallback=new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src='vendor/fflate-0.8.2/fflate.min.js';script.integrity='sha384-DT0Ls0mO7JmjTnT+oBuMhEJzYJO1zUqzuuMXNdnOmOQRIpN2BgSjvBV/j50NngIT';script.async=true;script.onload=()=>typeof window.fflate?.gunzipSync==='function'?resolve(window.fflate):reject(Error('Lecteur BPE incompatible'));script.onerror=()=>{script.remove();reject(Error('Lecteur BPE indisponible'));};document.head.append(script);
 }).catch(e=>{fallback=null;throw e;});
 return fallback;
}
async function get(file,key){
 const r=await fetch(root+file+'?v='+encodeURIComponent(key),file==='index-spatial.json'?{cache:'no-cache'}:{});if(!r.ok)throw Error('BPE HTTP '+r.status);
 if(!file.endsWith('.gz'))return r.json();
 const bytes=new Uint8Array(await r.arrayBuffer());if(bytes[0]!==31||bytes[1]!==139)return JSON.parse(new TextDecoder().decode(bytes));
 if(typeof DecompressionStream==='function')return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
 const f=await loadFallback();return JSON.parse(new TextDecoder().decode(f.gunzipSync(bytes)));
}
async function load(bounds,active,proximity){
 // The national view never triggers a national asset download.
 if(!smallBounds(bounds,!!proximity))throw Error('Zoomez pour consulter les équipements de cette zone');
 catalogue=catalogue||get('index-spatial.json',version).catch(e=>{catalogue=null;throw e;});
 const index=await catalogue,candidates=selectGroups(index,bounds);if(candidates.length>12)throw Error('Zoomez pour limiter la zone de consultation');
 const supported=new Set(Object.keys(index.by_category)),points=[];let covered=0;
 for(let offset=0;offset<candidates.length;offset+=3){
  const batch=candidates.slice(offset,offset+3);
  const groups=await Promise.all(batch.map(async ([file,meta])=>{
   const key=file+'-'+meta.sha256;let promise=cache.get(key);
   if(promise)cache.delete(key);else promise=get(file,meta.sha256.slice(0,20)).catch(e=>{cache.delete(key);throw e;});cache.set(key,promise);
   return [await promise,meta];
  }));
  for(const [g,m] of groups){const part=groupPoints(g,m,index,bounds,active);covered+=part.covered;points.push(...part.out);}
  while(cache.size>maxCachedGroups)cache.delete(cache.keys().next().value);
 }
 if(proximity)return {nearest:nearestByType(points,proximity.point,proximity.radius),covered,edition:index.reference};
 const cx=(bounds[0]+bounds[2])/2,cy=(bounds[1]+bounds[3])/2;points.sort((a,b)=>(a.lon-cx)**2+(a.lat-cy)**2-(b.lon-cx)**2-(b.lat-cy)**2);
 return {points:points.slice(0,1000),total:points.length,covered,supported,edition:index.reference,millesime:index.edition.split('-')[0]};
}
function nearestAt(point,radius){return load(radiusBounds(point,radius),new Set(['commerces','sante','ecoles','public','transports']),{point,radius});}
window.CIMBpe={load,nearestAt};
})();
