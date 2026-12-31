(()=>{
'use strict';
const pointOf=(address,parcel)=>{
 const obj=parcel||address;if(!obj||[obj.longitude,obj.latitude].some(v=>v==null||typeof v==='boolean'||typeof v==='string'&&!v.trim()))return null;
 const lon=Number(obj.longitude),lat=Number(obj.latitude);
 return Number.isFinite(lon)&&Number.isFinite(lat)&&Math.abs(lon)<=180&&Math.abs(lat)<=90?[lon,lat]:null;
};
const parentCode=code=>/^132(0[1-9]|1[0-6])$/.test(code)?'13055':/^751(0[1-9]|1[0-9]|20)$/.test(code)?'75056':/^6938[1-9]$/.test(code)?'69123':code;
function normalizeStatus(s){
 const raw=typeof s==='string'?s.trim():'';
 if(!raw)return 'Non mentionné';
 // Les libellés de la source restent intacts sur le fond, y compris les nuances d'intensité.
 const m=raw.match(/^risque\s+existant\s*[-–]\s*(.+)$/i);
 if(m)return 'Risque existant – '+m[1];
 if(/^risque existant$/i.test(raw))return 'Risque existant';
 if(/^risque non connu$/i.test(raw))return 'Risque non connu';
 if(/^risque inconnu$/i.test(raw))return 'Risque inconnu';
 return raw;
}
function reportAtPoint(data,code,point){
 const p=data?.adresse,actual=String(data?.commune?.codeInsee||'');
 const returned=pointOf(p,null);if(!returned||!actual||parentCode(actual)!==parentCode(code)||Math.max(Math.abs(returned[0]-point[0]),Math.abs(returned[1]-point[1]))>.001)throw Error('Localisation du rapport non confirmée');
 const radians=Math.PI/180,dy=(returned[1]-point[1])*radians,dx=(returned[0]-point[0])*radians;
 const h=Math.sin(dy/2)**2+Math.cos(point[1]*radians)*Math.cos(returned[1]*radians)*Math.sin(dx/2)**2;
 const shift=2*6371008.8*Math.asin(Math.sqrt(Math.min(1,h)));
 return {rows:riskRows(data),address:String(p.libelle||''),commune:String(data.commune?.libelle||''),shift};
}
function pm1Rows(obj){
 if(obj?.type!=='FeatureCollection'||!Array.isArray(obj.features)||!Number.isInteger(obj.numberMatched)||!Number.isInteger(obj.numberReturned)||obj.numberMatched!==obj.numberReturned||obj.features.length!==obj.numberReturned)throw Error('Réponse PM1 incomplète');
 const rows=new Map();
 for(const f of obj.features){
  const p=f?.properties;if(!p||String(p.suptype).toLowerCase()!=='pm1'||typeof p.gpu_status!=='string')throw Error('Assiette PM1 non conforme');
  if(p.gpu_status!=='production')continue;
  const title=String(p.nomsuplitt||p.nomass||'').trim();if(!title)throw Error('Intitulé PM1 absent');
  const key=String(p.idgen||p.idass||title);rows.set(key,{title,type:String(p.typeass||''),file:String(p.fichier||''),date:String(p.gpu_timestamp||'')});
 }
 return [...rows.values()].sort((a,b)=>a.title.localeCompare(b.title,'fr'));
}
function riskRows(report){
 const native=report?.risquesNaturels,tech=report?.risquesTechnologiques;
 if(!native||!tech||typeof native!=='object'||typeof tech!=='object'||Array.isArray(native)||Array.isArray(tech))throw Error('Rapport incomplet');
 return [...Object.entries(native).map(([k,v])=>({key:k,nature:'Naturels',...v})),...Object.entries(tech).map(([k,v])=>({key:k,nature:'Technologiques',...v}))].filter(v=>v.libelle).map(v=>({key:v.key,nature:v.nature,label:v.libelle,address:normalizeStatus(v.libelleStatutAdresse),commune:normalizeStatus(v.libelleStatutCommune),present:v.present===true}));
}
function propertyZones(obj){
 if(obj?.type!=='FeatureCollection'||!Array.isArray(obj.features))throw Error('Données d’urbanisme invalides');
 const zones=new Map();for(const f of obj.features){const p=f.properties;if(!p||p.gpu_status&&p.gpu_status!=='production')continue;
  const label=String(p.libelle||p.typezone||'').trim();if(!label)continue;const key=label+'|'+String(p.idurba||'');
  zones.set(key,{label,long:String(p.libelong||''),type:String(p.typezone||''),document:String(p.idurba||''),date:String(p.datvalid||p.datappro||''),url:/^https:\/\//.test(p.urlfic||'')?p.urlfic:null});
 }
 return [...zones.values()];
}
function countPoints(g){if(!g||!['Polygon','MultiPolygon'].includes(g.type))return Infinity;let n=0;const walk=a=>{if(Array.isArray(a)&&a.length>=2&&typeof a[0]==='number'&&typeof a[1]==='number'){if(!Number.isFinite(a[0])||!Number.isFinite(a[1]))throw Error('Géométrie invalide');n++}else if(Array.isArray(a))a.forEach(walk);else throw Error('Géométrie invalide')};try{walk(g.coordinates);return n}catch{return Infinity}}
if(typeof module!=='undefined'&&module.exports){module.exports={pointOf,parentCode,normalizeStatus,riskRows,propertyZones,countPoints,reportAtPoint,pm1Rows};return;}
const RISKS='https://www.georisques.gouv.fr/api/v1/resultats_rapport_risque';
const GPU='https://apicarto.ign.fr/api/gpu/';
const cache=new Map();
async function request(url,options={},maxBytes=0){
 const c=typeof AbortController==='function'?new AbortController():null;let timer;
 try{
  const req=fetch(url,{...options,...(c?{signal:c.signal}:{}),credentials:'omit'});
  const r=await Promise.race([req,new Promise((_,reject)=>{timer=setTimeout(()=>{c?.abort();reject(Error('Délai source dépassé'));},18000);})]);
  if(!r.ok)throw Error('Source HTTP '+r.status);
  if(!maxBytes)return await r.json();
  if(Number(r.headers.get('content-length'))>maxBytes)throw Error('Réponse source trop volumineuse');
  if(r.body?.getReader&&typeof TextDecoder==='function'){
   const reader=r.body.getReader(),decoder=new TextDecoder();let size=0,text='';
   for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();throw Error('Réponse source trop volumineuse');}text+=decoder.decode(value,{stream:true});}text+=decoder.decode();return JSON.parse(text);
  }
  const text=await r.text();if(text.length>maxBytes)throw Error('Réponse source trop volumineuse');return JSON.parse(text);
 }finally{clearTimeout(timer);}
}
function memo(key,fn){if(!cache.has(key)){cache.set(key,fn().catch(e=>{cache.delete(key);throw e;}));while(cache.size>12)cache.delete(cache.keys().next().value);}return cache.get(key);}
async function risks(code,point){
 const q=new URLSearchParams({latlon:point.join(',')});const data=await memo('risk-'+point.join(','),()=>request(RISKS+'?'+q));
 return reportAtPoint(data,code,point);
}
async function pm1(point){
 const q=new URLSearchParams({geom:JSON.stringify({type:'Point',coordinates:point}),categorie:'PM1'});
 return memo('pm1-'+point.join(','),async()=>pm1Rows(await request(GPU+'assiette-sup-s?'+q,{},8*1024*1024)));
}
async function gpu(layer,geom){
 const small=geom.type==='Point';const key=layer+'|'+JSON.stringify(geom);
 return memo(key,()=>small?request(GPU+layer+'?'+new URLSearchParams({geom:JSON.stringify(geom)})):request(GPU+layer,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({geom})}));
}
async function urban(point,parcel){
 let geom={type:'Point',coordinates:point},whole=false;
 if(parcel&&countPoints(parcel.geometry)<=800){geom=parcel.geometry;whole=true;}
 let zones=propertyZones(await gpu('zone-urba',geom));
 if(zones.length)return {zones,whole,municipality:null};
 const g={type:'Point',coordinates:point};
 const mun=await gpu('municipality',g);
 if(mun?.type!=='FeatureCollection'||!Array.isArray(mun.features))throw Error('Commune non qualifiée');
 const rows=mun.features.map(f=>f.properties||{});return {zones,whole,municipality:rows.length===1?rows[0]:null};
}
const el=(tag,txt)=>{const a=document.createElement(tag);if(txt)a.textContent=txt;return a};
const label=(p,k,v)=>{const row=el('p');row.style.cssText='margin:5px 0;font-size:13px';row.append(el('strong',k+' : '),document.createTextNode(v));p.append(row)};
function link(p,t,url){const a=el('a',t);a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.style.cssText='display:block;color:#1263ad;margin:6px 0';p.append(a)}
function table(p,rows){const t=el('table');t.style.cssText='width:100%;border-collapse:collapse;font:12px/1.35 system-ui;color:#26435e';const h=el('thead'),tr=el('tr');for(const k of ['Risque','Au point du rapport','Commune']){const th=el('th',k);th.style.cssText='text-align:left;padding:5px;border-bottom:1px solid #d5e0eb';tr.append(th)}h.append(tr);t.append(h);const b=el('tbody');for(const r of rows){const row=el('tr');for(const v of [r.label,r.address,r.commune]){const td=el('td',v);td.style.cssText='padding:5px;border-bottom:1px solid #e8edf2;vertical-align:top';row.append(td)}b.append(row)}t.append(b);p.append(t)}
function mount(parent,{code,address,parcel}){
 const point=pointOf(address,parcel);if(!point)return;
 const section=el('section');section.id='cimRisquesUrbanisme';section.style.cssText='margin:10px 0;padding:10px;border:1px solid #d5e0eb;border-radius:9px;color:#183a59';
 const h=el('strong','Urbanisme et risques');const b=el('button','Consulter le zonage et les risques');b.type='button';b.style.cssText='display:block;width:100%;min-height:44px;background:white;color:#1468ab;border:1px solid #b1c6dc;border-radius:8px;font-weight:700;margin:7px 0;cursor:pointer';section.append(h,b);
 const result=el('div');result.hidden=true;section.append(result);parent.append(section);
 window.CIMPEB?.mount(section,{point});
 window.CIMPatrimoine?.mount(section,{point,parcel});
 window.CIMBruitTransport?.mount(section,{point,code});
 b.onclick=async()=>{b.disabled=true;result.hidden=false;result.replaceChildren();
 const u=el('section'),r=el('section'),s=el('section');u.append(el('h4','Urbanisme · Géoportail'),el('p','Recherche…'));r.append(el('h4','Risques · Géorisques'),el('p','Recherche…'));s.dataset.cimPm1='';s.append(el('h4','Plans de prévention des risques (PM1)'),el('p','Recherche…'));result.append(u,r,s);
 const q=new URLSearchParams({latlon:point.join(',')});
 const jobs=[
 pm1(point).then(rows=>{if(!section.isConnected)return;s.replaceChildren(el('h4','Plans de prévention des risques (PM1)'));if(rows.length){for(const row of rows){label(s,'Plan repéré',row.title);if(row.type)label(s,'Emprise publiée',row.type);}}else s.append(el('p','Aucune assiette PM1 de production remontée par le Géoportail pour ce point.'));s.append(el('small','Il s’agit des périmètres publiés, pas du zonage réglementaire détaillé ni d’une conclusion sur le caractère inondable ou constructible du bien. Un résultat vide ne signifie pas absence de risque.'));s.dataset.state='ready';}).catch(()=>{if(section.isConnected){s.replaceChildren(el('h4','Plans de prévention des risques (PM1)'),el('p','Source indisponible ou réponse incomplète ; aucune conclusion n’est déduite.'));s.dataset.state='error';}}).finally(()=>{if(section.isConnected)link(s,'Consulter les documents de prévention sur le Géoportail','https://www.geoportail-urbanisme.gouv.fr/');}),
 urban(point,parcel).then(d=>{if(!section.isConnected)return;u.replaceChildren(el('h4','Urbanisme · Géoportail'));if(d.zones.length){label(u,'Périmètre',d.whole?'Polygone de la parcelle':'Point sélectionné (pas toute la parcelle)');for(const z of d.zones){label(u,'Zone',z.label+(z.long?' · '+z.long:''));if(z.document)label(u,'Document',z.document);if(z.date)label(u,'Date de validité déclarée',/^\d{8}$/.test(z.date)?z.date.slice(6)+'/'+z.date.slice(4,6)+'/'+z.date.slice(0,4):z.date);if(z.url)link(u,'Consulter le règlement publié',z.url)}}else if(d.municipality?.is_rnu===true)label(u,'RNU','Commune indiquée au règlement national d’urbanisme');else label(u,'Zonage','Aucune zone remontée : vérifier le document officiel');u.append(el('small','Cette consultation ne constitue ni un certificat d’urbanisme ni une garantie de constructibilité.'));}).catch(()=>{if(section.isConnected)u.replaceChildren(el('h4','Urbanisme · Géoportail'),el('p','Source temporairement indisponible ou géométrie non prise en charge.'));}).finally(()=>{if(section.isConnected)link(u,'Ouvrir le Géoportail de l’urbanisme','https://www.geoportail-urbanisme.gouv.fr/');}),
 risks(code,point).then(d=>{if(!section.isConnected)return;r.replaceChildren(el('h4','Risques · Géorisques'));if(d.commune)label(r,'Commune du rapport',d.commune);if(d.address)label(r,'Adresse retenue par Géorisques',d.address);if(d.shift>=10)label(r,'Écart avec le point sélectionné','environ '+Math.round(d.shift/10)*10+' m ; le rapport n’est pas établi exactement au point sélectionné');const principal=new Set(['inondation','remonteeNappe','retraitGonflementArgile','seisme','radon','feuForet']);table(r,d.rows.filter(x=>principal.has(x.key)));const more=el('details');more.append(el('summary','Tous les autres risques du rapport'));table(more,d.rows.filter(x=>!principal.has(x.key)));r.append(more,el('small','Le rapport Géorisques est informatif à l’adresse ou au point retenu par la source. Il ne couvre pas nécessairement toute la parcelle et ne remplace pas l’état réglementaire des risques. Non mentionné ou inconnu ne signifie pas absence de risque.'));}).catch(()=>{if(section.isConnected)r.replaceChildren(el('h4','Risques · Géorisques'),el('p','Rapport indisponible ou localisation non confirmée. Aucun risque n’est déduit.'));}).finally(()=>{if(section.isConnected){link(r,'Télécharger le rapport officiel au point','https://www.georisques.gouv.fr/api/v1/rapport_pdf?'+q);link(r,'Établir l’état des risques (ERRIAL)','https://errial.georisques.gouv.fr/')}})
 ];
 await Promise.all(jobs);b.disabled=false;};
}
window.CIMRisquesUrbanisme={mount};
})();

