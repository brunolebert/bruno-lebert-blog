(()=>{
'use strict';
const SERVICE='https://data.geopf.fr/geocodage/search',COMMUNES='https://geo.api.gouv.fr/communes/',codeOK=x=>typeof x==='string'&&/^(?:[0-9]{5}|2[AB][0-9]{3})$/.test(x);
const normal=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[-’']/g,' ').replace(/\s+/g,' ').trim();
const text=(v,max=160)=>typeof v==='string'&&v.trim()&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v)?v.trim():null;
function parts(query){
 const q=text(String(query||'').replace(/\s+/g,' ').trim(),160);if(!q||q.length<3||!/[A-Za-zÀ-ÖØ-öø-ÿŒœ0-9]/.test(q))return null;
 const postcode=q.match(/(?:^|\s)(\d{5})(?=\s|$)/)?.[1]||null;
 const number=q.replace(/\b\d{5}\b/g,'').trim().match(/^(\d+\s*(?:bis|ter|quater|[a-z])?)\b\s+/i)?.[1]||null;
 return {q,postcode,number:number?normal(number).replace(/\s/g,''):null};
}
function addressId(id,code){return typeof id==='string'&&id.startsWith(code+'_')&&/^(?:[0-9]{5}|2[AB][0-9]{3})_[A-Za-z0-9]{4,6}_[0-9]{5}(?:_[A-Za-z0-9]+)?$/.test(id);}
function point(g){return g?.type==='Point'&&Array.isArray(g.coordinates)&&g.coordinates.length===2&&g.coordinates.every(Number.isFinite)&&Math.abs(g.coordinates[0])<=180&&Math.abs(g.coordinates[1])<=90?g.coordinates:null;}
function urlFor(query){
 const p=parts(query);if(!p)throw Error('Recherche trop courte ou invalide');
 const u=new URL(SERVICE);u.searchParams.set('q',p.q);u.searchParams.set('index','address');u.searchParams.set('limit','8');if(p.postcode)u.searchParams.set('postcode',p.postcode);return u;
}
function decode(data,query){
 const q=parts(query);if(!q||data?.type!=='FeatureCollection'||!Array.isArray(data.features)||data.features.length>15)throw Error('Résultats IGN invalides');
 const found=[],seen=new Set(),streetFallback=[];
 const stop=new Set(['de','du','des','d','la','le','les','l']);const queryTerms=new Set(normal(q.q).replace(/^\d+\s*(?:bis|ter|quater)?\b\s*/,'').split(' ').filter(x=>x&&!stop.has(x)));

 for(const f of data.features){
  const p=f?.properties,g=point(f?.geometry);if(!g||p?._type!=='address'||!codeOK(p.citycode)||!text(p.city,100)||!/^\d{5}$/.test(p.postcode)||!Number.isFinite(p.score)||p.score<.60||p.score>1||q.postcode&&p.postcode!==q.postcode)continue;
  const label=text(p.label);if(!label)continue;
  if(p.type==='housenumber'){
   if(!text(p.housenumber,16)||!text(p.street,100)||!addressId(p.id,p.citycode))continue;
   if(!q.number||normal(p.housenumber).replace(/\s/g,'')!==q.number)continue;
  }else if(p.type==='municipality'){
   if(q.number||p.citycode!==p.id)continue;
  }else if(p.type==='street'){
   if(!text(p.street,100))continue;
   if(q.number){const streetTerms=normal(p.street).split(' ').filter(x=>x&&!stop.has(x));if(p.score<.65||!streetTerms.length||!streetTerms.every(x=>queryTerms.has(x)))continue;}
  }else continue;
  const key=p.type+'|'+p.citycode+'|'+label+'|'+g.join(',')+'|'+String(p.id);if(seen.has(key))continue;seen.add(key);
  const item={type:p.type,code:p.citycode,commune:p.city,postcode:p.postcode,number:p.type==='housenumber'?p.housenumber:'',street:p.street||'',id:p.id,label,lon:g[0],lat:g[1],score:p.score,uncertain:p.score<.85};if(q.number&&p.type==='street')streetFallback.push({...item,streetOnly:true});else found.push(item);
 }
 return (found.length?found:streetFallback).sort((a,b)=>b.score-a.score).slice(0,8);
}
function decodeCommune(d,code){
 if(!codeOK(code)||d?.code!==code||!text(d.nom,100)||!point(d.centre)||d.bbox?.type!=='Polygon'||!Array.isArray(d.bbox.coordinates?.[0]))throw Error('Commune officielle non confirmée');
 const ring=d.bbox.coordinates[0];if(ring.length<4||ring.length>20||ring.some(x=>!Array.isArray(x)||x.length!==2||!x.every(Number.isFinite)||Math.abs(x[0])>180||Math.abs(x[1])>90))throw Error('Emprise de commune invalide');
 const xs=ring.map(p=>p[0]),ys=ring.map(p=>p[1]),b=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
 if(b[0]>=b[2]||b[1]>=b[3]||b[2]-b[0]>10||b[3]-b[1]>10)throw Error('Emprise de commune invalide');
 const [lon,lat]=d.centre.coordinates;if(lon<b[0]||lon>b[2]||lat<b[1]||lat>b[3])throw Error('Centre hors emprise officielle');
 return {code,commune:d.nom,centre:{lon,lat},emprise:b,voies:'non indexées localement',adresses:'non indexées localement',external:true,source:'API Découpage administratif'};
}
if(typeof module!=='undefined'&&module.exports){module.exports={parts,decode,decodeCommune,urlFor,addressId};return;}
async function json(url,signal){
 const r=await fetch(url,{signal,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});if(!r.ok)throw Error('Service officiel indisponible (HTTP '+r.status+')');
 const length=Number(r.headers.get('content-length'));if(length>1_000_000)throw Error('Réponse trop volumineuse');const text=await r.text();if(text.length>1_000_000)throw Error('Réponse trop volumineuse');return JSON.parse(text);
}
async function search(query,signal){return decode(await json(urlFor(query),signal),query);}
async function commune(code,signal){if(!codeOK(code))throw Error('Commune invalide');const u=new URL(code,COMMUNES);u.searchParams.set('fields','nom,code,centre,bbox,codesPostaux');return decodeCommune(await json(u,signal),code);}
window.CIMBanLive={parts,search,commune};
})();
