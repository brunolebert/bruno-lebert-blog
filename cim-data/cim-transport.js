(()=>{
'use strict';
const categories=new Map([
 ['Station de métro','Métro'],['Station de tramway','Tramway'],['Gare voyageurs uniquement','Gare ferroviaire'],['Gare voyageurs et fret','Gare ferroviaire'],['Arrêt voyageurs','Halte ferroviaire'],['Gare routière','Gare routière'],['Gare téléphérique','Téléphérique']
]);
const geom=typeof module!=='undefined'&&module.exports?require('./cim-couches-cartographiques.js'):null;
const api=()=>geom?{searchBounds:geom.searchBounds,polygonMetric:geom.geometryMetric}:window.CIMGeometry;
const endpoint='https://data.geopf.fr/wfs';
function urlFor(point,radius){
 const bounds=api().searchBounds(point,radius);
 // Arrondis vers l'extérieur, pour ne pas couper une station à la limite du rayon.
 const nums=bounds.map((x,i)=>(i<2?Math.floor(x*1e5):Math.ceil(x*1e5))/1e5);
 const u=new URL(endpoint);u.search=new URLSearchParams({SERVICE:'WFS',VERSION:'2.0.0',REQUEST:'GetFeature',TYPENAMES:'BDTOPO_V3:equipement_de_transport',SRSNAME:'EPSG:4326',OUTPUTFORMAT:'application/json',COUNT:'250',PROPERTYNAME:'cleabs,nature,nature_detaillee,toponyme,nom_commercial,commune,etat_de_l_objet,precision_planimetrique,geometrie',CQL_FILTER:"BBOX(geometrie,"+nums.join(',')+",'EPSG:4326') AND etat_de_l_objet='En service' AND ("+[...categories.keys()].map(x=>"nature='"+x+"'").join(' OR ')+")"});return u;
}
const normalize=x=>String(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/[^a-z0-9]+/g,' ');
function rank(data,point,radius){
 if(data?.type!=='FeatureCollection'||!Array.isArray(data.features)||!Number.isInteger(data.numberMatched)||!Number.isInteger(data.numberReturned)||data.numberReturned!==data.features.length||data.numberMatched<data.numberReturned)throw Error('Réponse IGN non conforme');
 if(data.numberMatched!==data.numberReturned)return {incomplete:true,rows:[]};
 const dedup=new Map();
 for(const f of data.features){
  const p=f?.properties;if(!p||typeof p.cleabs!=='string'||!categories.has(p.nature)||p.etat_de_l_objet!=='En service'||!f.geometry)throw Error('Équipement IGN non conforme');
  const metric=api().polygonMetric(f.geometry,point);
  if(metric.metres>radius)continue;
  const name=String(p.nom_commercial||p.toponyme||'').trim()||'Nom non renseigné';
  const group=categories.get(p.nature),key=group+'|'+normalize(name)+'|'+normalize(p.commune||'')+(name==='Nom non renseigné'?'|'+p.cleabs:'');
  const item={id:p.cleabs,group,name,metres:metric.metres,inside:metric.inside,boundary:metric.boundary};
  const old=dedup.get(key);if(!old||item.metres<old.metres)dedup.set(key,item);
 }
 return {incomplete:false,rows:[...dedup.values()].sort((a,b)=>a.metres-b.metres||a.group.localeCompare(b.group)||a.name.localeCompare(b.name))};
}
if(typeof module!=='undefined'&&module.exports){module.exports={urlFor,rank};return;}
const el=(tag,text)=>{const a=document.createElement(tag);if(text!=null)a.textContent=text;return a;};
function distance(m){return m<25?'à proximité immédiate':m<1000?'environ '+Math.round(m/25)*25+' m':'environ '+(Math.round(m/100)/10).toLocaleString('fr-FR')+' km';}
function mount(parent,point,parcel,current){
 if(!api())return;
 const d=el('details');d.dataset.cimTransport='';d.style.cssText='border-top:1px solid #d5e0eb;margin:10px 0;padding-top:8px';
 const summary=el('summary','Stations et gares (IGN)');summary.style.cssText='font-size:13px;font-weight:700;cursor:pointer;padding:7px 0;min-height:32px';
 const intro=el('p','Métro, tramway, gares ferroviaires et routières, téléphériques. La recherche transmet à l’IGN un périmètre autour du point sélectionné. Les arrêts de bus urbains ne sont pas couverts par cette liste.');intro.style.cssText='font-size:12px;line-height:1.45';
 const label=el('label','Rayon : '),select=el('select');select.setAttribute('aria-label','Rayon des stations et gares');select.style.cssText='min-height:40px;padding:6px;border:1px solid #94adc5;background:white;color:#193e60;border-radius:6px;font-size:14px';
 for(const [v,t] of [[500,'500 m'],[1000,'1 km'],[3000,'3 km']]){const op=el('option',t);op.value=String(v);select.append(op);}select.value='1000';label.append(select);
 const btn=el('button','Rechercher avec l’IGN');btn.type='button';btn.style.cssText='display:block;width:100%;margin:7px 0;min-height:44px;background:white;border:1px solid #94adc5;border-radius:7px;color:#175d91;font-weight:700';
 const out=el('div');out.setAttribute('aria-live','polite');d.append(summary,intro,label,btn,out);parent.append(d);
 let seq=0,controller=null;
 const source=()=>{const a=el('a','Source : IGN, BD TOPO – équipements de transport');a.href='https://geoservices.ign.fr/bdtopo';a.target='_blank';a.rel='noopener noreferrer';a.style.cssText='display:block;color:#1263ad;margin-top:8px;font-size:12px';out.append(a);};
 function cancel(){seq++;controller?.abort();controller=null;}
 select.addEventListener('change',()=>{cancel();delete d.dataset.state;out.replaceChildren();btn.disabled=false;});
 d.addEventListener('toggle',()=>{if(!d.open){cancel();btn.disabled=false;}});
 btn.addEventListener('click',async()=>{
  cancel();const mine=seq,radius=Number(select.value);btn.disabled=true;d.dataset.state='loading';out.replaceChildren(el('p','Consultation des équipements IGN…'));
  controller=typeof AbortController==='function'?new AbortController():null;let timeout;
  try{
   const req=fetch(urlFor(point,radius),controller?{signal:controller.signal}:{});
   const response=await Promise.race([req,new Promise((_,reject)=>{timeout=setTimeout(()=>{if(mine===seq)controller?.abort();reject(Error('Délai IGN dépassé'));},15000);})]);
   if(!response.ok)throw Error('IGN HTTP '+response.status);
   const result=rank(await response.json(),point,radius);
   if(mine!==seq||!current()||!d.isConnected||!d.open)return;
   out.replaceChildren();
   if(result.incomplete){out.append(el('p','Trop de résultats pour garantir les plus proches. Réduisez le rayon puis relancez.'));d.dataset.state='incomplete';}
   else{
    if(!result.rows.length)out.append(el('p','Aucune station ou gare de ce référentiel repérée dans ce rayon.'));
    for(const row of result.rows.slice(0,8)){const r=el('p');r.style.cssText='margin:5px 0;padding:7px 0;border-bottom:1px solid #dbe5ed';r.dataset.transportId=row.id;r.dataset.metres=String(Math.round(row.metres));r.append(el('strong',row.name),el('br'),document.createTextNode(row.group+' · '+distance(row.metres)));out.append(r);}
    if(result.rows.length>8)out.append(el('small',result.rows.length+' lieux recensés ; les huit plus proches sont affichés.'));
    d.dataset.state='ready';
   }
   out.append(el('p',(parcel?'Distance depuis le point de référence de la parcelle. ':'Distance depuis les coordonnées de l’adresse. ')+'Distance approximative à vol d’oiseau vers l’emprise cartographique, pas vers une entrée piétonne. Aucun horaire ni service voyageurs en temps réel.'));source();
  }catch(e){if(mine!==seq||!current()||!d.isConnected||!d.open)return;out.replaceChildren(el('p','Service IGN momentanément indisponible. Réessayez sans quitter la page.'));source();d.dataset.state='error';}
  finally{clearTimeout(timeout);if(mine===seq){controller=null;btn.disabled=false;}}
 });
}
window.CIMTransport={mount};
})();
