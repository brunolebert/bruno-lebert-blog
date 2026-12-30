(()=>{
'use strict';
const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
const addressNorm=s=>{const n=normalize(s),m=n.match(/^(\d+)(?:\s+(bis|ter|quater))?\s+([a-z]+)(?:\s+|$)(.*)$/);if(!m)return n;const aliases={r:'rue',av:'avenue',bd:'boulevard',bld:'boulevard',pl:'place',imp:'impasse',che:'chemin',ch:'chemin',all:'allee',rte:'route',pas:'passage',sq:'square',qu:'quai',crs:'cours'};return [m[1],m[2],aliases[m[3]]||m[3],m[4]].filter(Boolean).join(' ');};
const geo=(a,b)=>{if(!a||!b)return null;const p=Math.PI/180;return 6371000*2*Math.asin(Math.sqrt(Math.sin((a[1]-b[1])*p/2)**2+Math.cos(a[1]*p)*Math.cos(b[1]*p)*Math.sin((a[0]-b[0])*p/2)**2));};
function match(bundle,{address,parcel}){
 if(!bundle)return {status:'not-covered',rows:[]};
 const idx=new Set();
 if(address){
  const key=addressNorm(String(address.numero||'')+' '+String(address.voie||''));
  if(!/^[0-9]+ /.test(key))return {status:'no-exact',rows:[]};
  const point=[address.longitude,address.latitude];
  for(const i of bundle.byAddress[key]||[]){
   const pair=bundle.rows[i]?.[1];const d=point.every(x=>x!=null&&Number.isFinite(Number(x)))&&pair?geo(point.map(Number),pair):null;
   if(d==null||d<=25)idx.add(i);
  }
 }else if(parcel){
  for(const id of [parcel.idu,parcel.key].filter(x=>/^[0-9A-Z]{14}$/.test(x||'')))for(const i of bundle.byParcel[id]||[])idx.add(i);
 }else return {status:'not-selected',rows:[]};
 const rows=[...idx].map(i=>bundle.rows[i]).filter(Boolean);
 return {status:rows.length===1?'exact':rows.length>1?'multiple':'no-exact',rows,method:address?'adresse déclarée exacte':'référence cadastrale déclarée'};
}
if(typeof module!=='undefined'&&module.exports){module.exports={normalize,addressNorm,geo,match};return;}
const version='20261230-rnic1';
const read=async file=>{const r=await fetch('rnic/'+file+'?v='+version);if(!r.ok)throw Error('RNIC source');if(!file.endsWith('.gz'))return r.json();const bytes=new Uint8Array(await r.arrayBuffer());return bytes[0]===31&&bytes[1]===139?new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json():JSON.parse(new TextDecoder().decode(bytes));};
let catalogue;const cache=new Map();
async function find(code,q){
 catalogue=catalogue||read('catalogue.json').catch(e=>{catalogue=null;throw e;});
 const cat=await catalogue;if(cat.schema!=='cim-rnic-catalogue-1')throw Error('RNIC catalogue schema');
 const e=cat.territoires[code];if(!e)return {status:cat.coverage_scope_codes.includes(code)?'no-registration':'not-covered',rows:[]};
 if(!cache.has(e.file)){cache.set(e.file,read(e.file).catch(err=>{cache.delete(e.file);throw err;}));while(cache.size>5)cache.delete(cache.keys().next().value);}
 const group=await cache.get(e.file);if(group.schema!=='cim-rnic-group-1'||group.edition!==cat.edition||group.bundles[code]?.code!==code)throw Error('RNIC group schema');
 return {...match(group.bundles[code],q),edition:cat.edition};
}
window.CIMRnic={find};
})();
