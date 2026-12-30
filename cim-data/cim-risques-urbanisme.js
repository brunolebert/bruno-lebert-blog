(()=>{
'use strict';
const pointOf=(address,parcel)=>{
 const obj=parcel||address;if(!obj)return null;const lon=Number(obj.longitude),lat=Number(obj.latitude);
 return Number.isFinite(lon)&&Number.isFinite(lat)&&!(obj.longitude==null||obj.latitude==null)&&Math.abs(lon)<=180&&Math.abs(lat)<=90?[lon,lat]:null;
};
const parentCode=code=>/^132(0[1-9]|1[0-6])$/.test(code)?'13055':/^751(0[1-9]|1[0-9]|20)$/.test(code)?'75056':/^6938[1-9]$/.test(code)?'69123':code;
function normalizeStatus(s){
 const x=String(s||'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 if(!x)return 'Non mentionné';
 if(x.includes('non connu'))return 'Pas de risque connu';
 if(x.includes('non concerne'))return 'Non concerné';
 if(x.includes('inconnu'))return 'Inconnu';
 if(x.includes('important'))return 'Important';
 if(x.includes('modere'))return 'Modéré';
 if(x.includes('faible'))return 'Faible';
 if(x.includes('fort'))return 'Fort';
 if(x.includes('existant'))return 'Existant';
 if(x.includes('concerne'))return 'Concerné';
 return String(s);
}
function riskRows(report){
 const native=report?.risquesNaturels,tech=report?.risquesTechnologiques;
 if(!native||!tech||typeof native!=='object'||typeof tech!=='object')throw Error('Rapport incomplet');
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
if(typeof module!=='undefined'&&module.exports){module.exports={pointOf,parentCode,normalizeStatus,riskRows,propertyZones,countPoints};return;}
const RISKS='https://www.georisques.gouv.fr/api/v1/resultats_rapport_risque';
const GPU='https://apicarto.ign.fr/api/gpu/';
const cache=new Map();
async function request(url,options={}){
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),18000);
 try{const r=await fetch(url,{...options,signal:c.signal,credentials:'omit'});if(!r.ok)throw Error('Source HTTP '+r.status);return await r.json();}finally{clearTimeout(timer);}
}
function memo(key,fn){if(!cache.has(key)){cache.set(key,fn().catch(e=>{cache.delete(key);throw e;}));while(cache.size>12)cache.delete(cache.keys().next().value);}return cache.get(key);}
async function risks(code,point){
 const q=new URLSearchParams({latlon:point.join(',')});const data=await memo('risk-'+point.join(','),()=>request(RISKS+'?'+q));
 const p=data?.adresse;if(!p||!Number.isFinite(Number(p.longitude))||!Number.isFinite(Number(p.latitude))||Math.abs(Number(p.longitude)-point[0])>.001||Math.abs(Number(p.latitude)-point[1])>.001)throw Error('Point du rapport non confirmé');
 const actual=String(data.commune?.codeInsee||'');
 if(actual&&parentCode(actual)!==parentCode(code))throw Error('Commune du rapport différente du point sélectionné');
 return {rows:riskRows(data),address:String(p.libelle||''),commune:String(data.commune?.libelle||'')};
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
function table(p,rows){const t=el('table');t.style.cssText='width:100%;border-collapse:collapse;font:12px/1.35 system-ui;color:#26435e';const h=el('thead'),tr=el('tr');for(const k of ['Risque','Au point','Commune']){const th=el('th',k);th.style.cssText='text-align:left;padding:5px;border-bottom:1px solid #d5e0eb';tr.append(th)}h.append(tr);t.append(h);const b=el('tbody');for(const r of rows){const row=el('tr');for(const v of [r.label,r.address,r.commune]){const td=el('td',v);td.style.cssText='padding:5px;border-bottom:1px solid #e8edf2;vertical-align:top';row.append(td)}b.append(row)}t.append(b);p.append(t)}
function mount(parent,{code,address,parcel}){
 const point=pointOf(address,parcel);if(!point)return;
 const section=el('section');section.id='cimRisquesUrbanisme';section.style.cssText='margin:10px 0;padding:10px;border:1px solid #d5e0eb;border-radius:9px;color:#183a59';
 const h=el('strong','Urbanisme et risques');const b=el('button','Consulter le zonage et les risques');b.type='button';b.style.cssText='display:block;width:100%;min-height:44px;background:white;color:#1468ab;border:1px solid #b1c6dc;border-radius:8px;font-weight:700;margin:7px 0;cursor:pointer';section.append(h,b);
 const result=el('div');result.hidden=true;section.append(result);parent.append(section);
 b.onclick=async()=>{b.disabled=true;result.hidden=false;result.replaceChildren();
 const u=el('section'),r=el('section');u.append(el('h4','Urbanisme · Géoportail'),el('p','Recherche…'));r.append(el('h4','Risques · Géorisques'),el('p','Recherche…'));result.append(u,r);
 const q=new URLSearchParams({latlon:point.join(',')});
 const jobs=[
 urban(point,parcel).then(d=>{if(!section.isConnected)return;u.replaceChildren(el('h4','Urbanisme · Géoportail'));if(d.zones.length){label(u,'Périmètre',d.whole?'Polygone de la parcelle':'Point sélectionné (pas toute la parcelle)');for(const z of d.zones){label(u,'Zone',z.label+(z.long?' · '+z.long:''));if(z.document)label(u,'Document',z.document);if(z.date)label(u,'Date de validité déclarée',/^\d{8}$/.test(z.date)?z.date.slice(6)+'/'+z.date.slice(4,6)+'/'+z.date.slice(0,4):z.date);if(z.url)link(u,'Consulter le règlement publié',z.url)}}else if(d.municipality?.is_rnu===true)label(u,'RNU','Commune indiquée au règlement national d’urbanisme');else label(u,'Zonage','Aucune zone remontée : vérifier le document officiel');u.append(el('small','Cette consultation ne constitue ni un certificat d’urbanisme ni une garantie de constructibilité.'));}).catch(()=>{if(section.isConnected)u.replaceChildren(el('h4','Urbanisme · Géoportail'),el('p','Source temporairement indisponible ou géométrie non prise en charge.'));}).finally(()=>{if(section.isConnected)link(u,'Ouvrir le Géoportail de l’urbanisme','https://www.geoportail-urbanisme.gouv.fr/');}),
 risks(code,point).then(d=>{if(!section.isConnected)return;r.replaceChildren(el('h4','Risques · Géorisques'));if(d.commune)label(r,'Commune du rapport',d.commune);const principal=new Set(['inondation','remonteeNappe','retraitGonflementArgile','seisme','radon','feuForet']);table(r,d.rows.filter(x=>principal.has(x.key)));const more=el('details');more.append(el('summary','Tous les autres risques du rapport'));table(more,d.rows.filter(x=>!principal.has(x.key)));r.append(more,el('small','Le rapport Géorisques est informatif au point indiqué, distinct de l’état réglementaire des risques. Non mentionné ou inconnu ne signifie pas absence de risque.'));}).catch(()=>{if(section.isConnected)r.replaceChildren(el('h4','Risques · Géorisques'),el('p','Rapport indisponible ou localisation non confirmée. Aucun risque n’est déduit.'));}).finally(()=>{if(section.isConnected){link(r,'Télécharger le rapport officiel au point','https://www.georisques.gouv.fr/api/v1/rapport_pdf?'+q);link(r,'Établir l’état des risques (ERRIAL)','https://errial.georisques.gouv.fr/')}})
 ];
 await Promise.all(jobs);b.disabled=false;};
}
window.CIMRisquesUrbanisme={mount};
})();
