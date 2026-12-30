(()=>{
'use strict';
const version='20261230-bpe1',root='bpe/';
let catalogue;const cache=new Map();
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
if(typeof module!=='undefined'&&module.exports){module.exports={intersects,pick,distanceM,nearestByType,radiusBounds};return;}
async function get(file){
 const r=await fetch(root+file+'?v='+version);if(!r.ok)throw Error('BPE HTTP '+r.status);
 if(!file.endsWith('.gz'))return r.json();
 const bytes=new Uint8Array(await r.arrayBuffer());return bytes[0]===31&&bytes[1]===139?new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json():JSON.parse(new TextDecoder().decode(bytes));
}
async function load(bounds,active,proximity){
 catalogue=catalogue||get('catalogue.json').catch(e=>{catalogue=null;throw e;});
 const cat=await catalogue;if(cat.schema!=='cim-bpe-catalogue-1')throw Error('Catalogue BPE invalide');
 const candidates=Object.entries(cat.territoires).filter(([c,m])=>intersects(m.bbox,bounds));
 const supported=new Set(Object.keys(cat.by_category));const points=[];
 const files=[...new Set(candidates.map(([c,m])=>m.file))];
 const groups=await Promise.all(files.map(async file=>{
  if(!cache.has(file)){cache.set(file,get(file).catch(e=>{cache.delete(file);throw e;}));}
  return [file,await cache.get(file)];
 }));while(cache.size>8)cache.delete(cache.keys().next().value);
 const byfile=new Map(groups);
 for(const [code,m] of candidates){const g=byfile.get(m.file);if(g.schema!=='cim-bpe-group-1'||g.edition!==cat.edition)throw Error('Lot BPE incohérent');points.push(...pick(g,code,bounds,active,cat.types));}
 if(proximity)return {nearest:nearestByType(points,proximity.point,proximity.radius),covered:candidates.length,edition:cat.reference};
 const cx=(bounds[0]+bounds[2])/2,cy=(bounds[1]+bounds[3])/2;points.sort((a,b)=>(a.lon-cx)**2+(a.lat-cy)**2-(b.lon-cx)**2-(b.lat-cy)**2);
 return {points:points.slice(0,1000),total:points.length,covered:candidates.length,supported,edition:cat.reference};
}
function nearestAt(point,radius){return load(radiusBounds(point,radius),new Set(['commerces','sante','ecoles','public','transports']),{point,radius});}
window.CIMBpe={load,nearestAt};
})();
