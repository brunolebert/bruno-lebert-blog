(function(global){
'use strict';
const endpoint='https://data.geopf.fr/wfs';
const cache=new Map();let active=null;
const number=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:1});
const idPattern=/^BATIMENT[0-9]{16}$/;
const fields='cleabs,nature,usage_1,usage_2,nombre_de_logements,nombre_d_etages,hauteur,precision_altimetrique,etat_de_l_objet,date_modification';
function wkt(geo){
 let n=0;
 function ring(r){
  if(!Array.isArray(r)||r.length<4)throw Error('Contour invalide');
  const end=r[r.length-1],start=r[0];if(!Array.isArray(start)||!Array.isArray(end)||start[0]!==end[0]||start[1]!==end[1])throw Error('Anneau non fermé');
  return '('+r.map(p=>{if(!Array.isArray(p)||!Number.isFinite(p[0])||!Number.isFinite(p[1])||Math.abs(p[0])>180||Math.abs(p[1])>90||++n>500)throw Error('Contour trop complexe ou invalide');return p.slice(0,2).join(' ');}).join(',')+')';
 }
 function poly(p){if(!Array.isArray(p)||!p.length)throw Error('Polygone absent');return '('+p.map(ring).join(',')+')';}
 if(geo?.type==='Polygon')return 'POLYGON'+poly(geo.coordinates);
 if(geo?.type==='MultiPolygon'&&Array.isArray(geo.coordinates)&&geo.coordinates.length)return 'MULTIPOLYGON('+geo.coordinates.map(poly).join(',')+')';
 throw Error('Géométrie non prise en charge');
}
const num=(v)=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
function parse(data){
 if(!data||!Array.isArray(data.features)||!Number.isInteger(data.numberMatched)||data.numberMatched<0||data.numberReturned!==data.features.length||data.numberMatched<data.features.length)throw Error('Réponse IGN invalide');
 const rows=new Map();
 for(const f of data.features){
  const p=f?.properties;if(!p||!idPattern.test(p.cleabs))throw Error('Identifiant bâtiment invalide');
  if(rows.has(p.cleabs))throw Error('Objet bâtiment dupliqué');
  rows.set(p.cleabs,{id:p.cleabs,nature:p.nature||null,usage:p.usage_1||null,usage2:p.usage_2||null,logements:num(p.nombre_de_logements),etages:num(p.nombre_d_etages),hauteur:p.hauteur>0?num(p.hauteur):null,precision:num(p.precision_altimetrique),etat:p.etat_de_l_objet||null,date:typeof p.date_modification==='string'?p.date_modification.slice(0,10):null});
 }
 return {rows:[...rows.values()],total:data.numberMatched,truncated:data.numberMatched>rows.size};
}
function cancel(){if(active){active.abort();active=null;}}
async function lookup(parcel){
 if(!/^[A-Z0-9]{14}$/.test(parcel?.idu||''))throw Error('Parcelle non identifiée');
 const shape=wkt(parcel.geometry);
 const key=parcel.idu+'|'+shape;
 if(cache.has(key))return cache.get(key);
 const url=new URL(endpoint);url.search=new URLSearchParams({SERVICE:'WFS',VERSION:'2.0.0',REQUEST:'GetFeature',TYPENAMES:'BDTOPO_V3:batiment',OUTPUTFORMAT:'application/json',COUNT:'20',CQL_FILTER:'INTERSECTS(geometrie,SRID=4326;'+shape+')',PROPERTYNAME:fields});
 if(url.href.length>7000)throw Error('Contour trop complexe pour une requête fiable');
 cancel();const ctl=new AbortController();active=ctl;const timeout=setTimeout(()=>ctl.abort(),16000);
 try{const r=await fetch(url,{signal:ctl.signal,credentials:'omit'});
  if(!r.ok)throw Error('Source IGN momentanément indisponible');
  const result=parse(await r.json());cache.set(key,result);while(cache.size>40)cache.delete(cache.keys().next().value);return result;
 }finally{clearTimeout(timeout);if(active===ctl)active=null;}
}
function mount(parent,parcel,isCurrent,{eager=false}={}){
 const details=document.createElement('details');details.dataset.cimBatiments='1';details.style.cssText='margin:10px 0;padding:7px 0;border-bottom:1px solid #d5e0eb;color:#25445b';
 const summary=document.createElement('summary');summary.textContent='Bâtiments et caractéristiques (IGN)';summary.style.cssText='font-size:13px;font-weight:650;cursor:pointer;min-height:28px';details.append(summary);
 const body=document.createElement('div');body.setAttribute('aria-live','polite');details.append(body);const glance=document.createElement('p');glance.style.cssText='font-size:13px;margin:5px 0;color:#25445b';glance.setAttribute('role','status');if(eager){glance.textContent='Bâtiments : recherche IGN…';parent.append(glance);}parent.append(details);
 let loaded=false,busy=false;
 const line=(parent,name,val)=>{const p=document.createElement('p');p.style.cssText='margin:4px 0;font-size:13px';const b=document.createElement('strong');b.textContent=name+' : ';p.append(b,document.createTextNode(val));parent.append(p);};
 const source=()=>{const p=document.createElement('small');p.textContent='IGN BD TOPO® · objets dont le contour intersecte la parcelle (même partiellement). Les données décrivent des objets cartographiques, parfois contigus, pas un logement ni ses limites juridiques. Contours ou attributs peuvent manquer. ';const a=document.createElement('a');a.textContent='Source officielle';a.href='https://www.data.gouv.fr/datasets/bd-topo-r';a.target='_blank';a.rel='noopener noreferrer';p.append(a);body.append(p);};
 async function load(force=false){
  if((!details.open&&!force)||loaded||busy||!isCurrent())return;busy=true;body.textContent='Recherche dans la base IGN…';
  try{const result=await lookup(parcel);
   if(!isCurrent()||!details.isConnected)return;loaded=true;body.replaceChildren();if(eager)glance.textContent='Bâtiments : '+result.total+' objet'+(result.total===1?'':'s')+' cartographié'+(result.total===1?'':'s')+' en intersection';
   line(body,'Objets bâtis cartographiés',result.total?String(result.total)+(result.truncated?' (20 affichés maximum)':''):'Aucun contour en intersection dans la source');
   for(let i=0;i<result.rows.length;i++){
    const r=result.rows[i];const box=document.createElement('section');box.style.cssText='padding:8px;margin:6px 0;border:1px solid #d5e0eb;border-radius:8px;background:#f5f8fb';
    const title=document.createElement('strong');title.textContent='Bâtiment '+(i+1)+(r.usage&&r.usage!=='Indifférencié'?' · '+r.usage:'');box.append(title);
    if(r.hauteur!==null)line(box,'Hauteur cartographique',number.format(r.hauteur)+' m'+(r.precision!==null?' (précision altimétrique indiquée : '+number.format(r.precision)+' m)':''));
    if(r.etages!==null)line(box,'Nombre d’étages indiqué',String(r.etages));
    if(r.logements!==null)line(box,'Nombre de logements indiqué',String(r.logements));
    if(r.hauteur===null&&r.etages===null&&r.logements===null)line(box,'Caractéristiques','Non renseignées');
    if(r.etat&&r.etat!=='En service')line(box,'État cartographique',r.etat);
    const info=document.createElement('details');const s=document.createElement('summary');s.textContent='Référence et date de la donnée';info.append(s);line(info,'Identifiant IGN',r.id);if(r.date)line(info,'Dernière modification de l’objet',r.date);if(r.nature&&r.nature!=='Indifférenciée')line(info,'Nature',r.nature);if(r.usage2&&r.usage2!=='Indifférencié')line(info,'Autre usage',r.usage2);box.append(info);body.append(box);
   }
   source();
  }catch(e){if(!isCurrent()||!details.isConnected)return;body.replaceChildren();if(eager)glance.textContent='Bâtiments : source IGN indisponible';line(body,'Données indisponibles',/Contour|Géométrie/.test(e.message)?'Contour non compatible avec une interrogation exacte.':'Source non accessible pour le moment. Refermez puis rouvrez pour réessayer.');source();}
  finally{busy=false;}
 }
 details.addEventListener('toggle',()=>load());
 if(eager)load(true);return details;
}
const api={wkt,parse,lookup,mount,cancel};if(typeof module!=='undefined'&&module.exports)module.exports=api;else global.CIMBatiments=api;
})(typeof window!=='undefined'?window:globalThis);
