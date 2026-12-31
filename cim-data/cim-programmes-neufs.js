(function(){
'use strict';
const SOURCES={
 rennes:{label:'Rennes Métropole',api:'https://data.rennesmetropole.fr/api/explore/v2.1/catalog/datasets/programme_immobilier',page:'https://data.rennesmetropole.fr/explore/dataset/programme_immobilier/',license:'ODbL 1.0',bounds:[-2.1,47.8,-1.2,48.5]},
 nantes:{label:'Nantes Métropole',api:'https://data.nantesmetropole.fr/api/explore/v2.1/catalog/datasets/244400404_logements-abordables-nantes-metropole',metadata:'https://www.data.gouv.fr/api/1/datasets/68779b781e93340c3534b313/',sales:'https://metropole.nantes.fr/achat-logement-abordable',page:'https://data.nantesmetropole.fr/explore/dataset/244400404_logements-abordables-nantes-metropole/',license:'Licence Ouverte 2.0',bounds:[-2.0,46.9,-1.1,47.6]},
 lyon:{label:'Métropole de Lyon',api:'https://data.grandlyon.com/geoserver/metropole-de-lyon/ows?SERVICE=WFS&VERSION=2.0.0&request=GetFeature&typename=metropole-de-lyon:car_care.bail_reel_solidaire&outputFormat=application/json&SRSNAME=EPSG:4326',metadata:'https://www.data.gouv.fr/api/1/datasets/6973fe29a9cbd3f1a799d669/',page:'https://www.data.gouv.fr/datasets/programmes-en-bail-reel-solidaire-brs-de-la-metropole-de-lyon/',sales:'https://www.grandlyon.com/mes-services-au-quotidien/se-loger-ameliorer-ou-louer-son-logement/acheter-un-logement-abordable',license:'Licence Ouverte 2.0',bounds:[4.6,45.4,5.2,46.0]}
};
const text=v=>typeof v==='string'?v.trim():'';
function site(v){try{let s=text(v);if(!s)return null;if(s.startsWith('www.'))s='https://'+s;const u=new URL(s);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null}catch{return null}}
function project(kind,r){
 const src=SOURCES[kind],feature=kind==='lyon'?r:null;if(feature)r=feature.properties||{};const coords=feature?.geometry?.type==='Point'?feature.geometry.coordinates:null,p=feature?(Array.isArray(coords)&&coords.length===2?{lon:coords[0],lat:coords[1]}:null):r?.geo_point_2d;
 if(!src||!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lon)||p.lon<src.bounds[0]||p.lat<src.bounds[1]||p.lon>src.bounds[2]||p.lat>src.bounds[3])return null;
 const n=kind==='nantes',ly=kind==='lyon',name=text(ly?r.nom:n?r.nom_commercial:r.nom_prog),commune=text(r.commune),id=ly?r.gid:n?r.gid:r.id_sig;
 if(!name||!commune||!Number.isSafeInteger(id)||(!n&&!ly&&text(r.publication).toLowerCase()!=='oui')||(ly&&!/^en cours de commer/i.test(text(r.etat))))return null;
 if(ly)return {kind,id,name,commune,lat:p.lat,lon:p.lon,address:text(r.adresse),type:'Accession BRS',rooms:'',access:'BRS',promoter:text(r.operateur),website:null,asOf:/^\d{4}-\d{2}-\d{2}$/.test(text(r.datemaj))?text(r.datemaj):'',status:'Commercialisation signalée par la Métropole, disponibilité à confirmer'};
 return {kind,id,name,commune,lat:p.lat,lon:p.lon,address:n?text(r.adresse):'',type:n?'Accession abordable':text(r.forme_urbaine),rooms:n?'':text(r.type_logmt),access:n?text(r.formule_accession):'',promoter:n?text(r.promoteur):'',website:n?site(r.site_internet):null};
}
const LYON_SNAPSHOT='programmes/lyon-brs-secours.json',NANTES_SNAPSHOT='programmes/nantes-accession-secours.json';
function lyonCatalogue(j){const src=SOURCES.lyon,total=j?.totalFeatures??j?.numberMatched;if(j?.type!=='FeatureCollection'||!Array.isArray(j.features)||!Number.isSafeInteger(total)||total!==j.features.length||total>1000)throw Error('Catalogue lyonnais incomplet');const rows=[],seen=new Set();for(const f of j.features){const p=project('lyon',f);if(p&&!seen.has(p.id)){seen.add(p.id);rows.push(p)}}const processed=rows.map(r=>r.asOf).filter(Boolean).sort().at(-1)||'';return {rows,raw:total,processed,source:src};}
function parseLyonSnapshot(s,now=Date.now()){const src=SOURCES.lyon;if(s?.schema!==1||s.source!==src.api||s.metadata_source!==src.metadata||s.publisher!==src.label||s.licence!=='lov2'||!/^\d{4}-\d{2}-\d{2}$/.test(s.collected)||!(/^[a-f0-9]{64}$/.test(s.raw_sha256))||!(/^[a-f0-9]{64}$/.test(s.metadata_sha256)))throw Error('Copie lyonnaise non qualifiée');const age=(now-Date.parse(s.collected))/86400000;if(!Number.isFinite(age)||age< -1||age>30)throw Error('Copie lyonnaise trop ancienne');return {...lyonCatalogue(s.catalogue),fallback:true,collected:s.collected};}
function parseNantesSnapshot(s,now=Date.now()){const src=SOURCES.nantes;if(s?.schema!==1||s.source!==src.api||s.metadata_source!==src.metadata||s.publisher!==src.label||s.licence!=='lov2'||!/^\d{4}-\d{2}-\d{2}$/.test(s.collected)||!['raw_sha256','metadata_sha256','catalogue_sha256'].every(k=>/^[a-f0-9]{64}$/.test(s[k]))||!Number.isSafeInteger(s.total)||s.total<0||s.total>1000||!Array.isArray(s.rows)||s.rows.length!==s.total)throw Error('Copie nantaise non qualifiée');const age=(now-Date.parse(s.collected))/86400000,origin=(now-Date.parse(s.processed))/86400000;if(!Number.isFinite(age)||!Number.isFinite(origin)||age< -1||age>14||origin< -1||origin>14)throw Error('Copie nantaise trop ancienne');const rows=s.rows.map(r=>project('nantes',r));if(rows.some(r=>!r)||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('Copie nantaise incohérente');return {rows,raw:s.total,processed:s.processed,source:src,fallback:true,collected:s.collected};}
async function loadWithFallback(kind,request=fetch){try{return await load(kind,request);}catch(e){if(!['lyon','nantes'].includes(kind)||/Métadonnées.*modifiées/.test(String(e?.message)))throw e;const snapshot=kind==='lyon'?LYON_SNAPSHOT:NANTES_SNAPSHOT;const r=await request(snapshot+'?v=20261231-1',{signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(15000):undefined});if(!r.ok)throw e;return kind==='lyon'?parseLyonSnapshot(await r.json()):parseNantesSnapshot(await r.json());}}
async function load(kind,request=fetch){
 const src=SOURCES[kind];if(!src)throw Error('Source inconnue');
 const get=async u=>{const r=await request(u,{signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(15000):undefined});if(!r.ok)throw Error('HTTP '+r.status);return r.json()};
 if(kind==='lyon'){const meta=await get(src.metadata);if(meta?.organization?.name!==src.label||meta?.license!=='lov2'||!meta?.resources?.some(r=>r.format==='geojson'&&r.url===src.api))throw Error('Métadonnées, source ou licence modifiées');const j=await get(src.api);return lyonCatalogue(j);}
 const meta=await get(src.api),m=meta?.metas?.default;
 if(!m||m.publisher!==src.label||!text(m.license).toLowerCase().includes(kind==='rennes'?'odbl':'ouverte'))throw Error('Métadonnées ou licence modifiées');
 let count=null,raw=[],offset=0;
 for(;offset<1000;offset+=100){const j=await get(src.api+'/records?limit=100&offset='+offset);
 if(!Number.isSafeInteger(j.total_count)||j.total_count<0||j.total_count>1000||!Array.isArray(j.results)||j.results.length>100)throw Error('Réponse non conforme');
 if(count===null)count=j.total_count;else if(count!==j.total_count)throw Error('Données modifiées pendant la lecture');
 raw.push(...j.results);if(raw.length>=count)break;if(!j.results.length)throw Error('Pagination incomplète');}
 if(raw.length!==count)throw Error('Pagination incomplète');
 const rows=[],seen=new Set();for(const r of raw){const p=project(kind,r);if(!p)continue;const key=JSON.stringify(p);if(!seen.has(key)){seen.add(key);rows.push(p)}}
 const processed=text(m.modified)||text(m.data_processed),age=(Date.now()-Date.parse(kind==='rennes'?m.modified:processed))/86400000,archived=!Number.isFinite(age)||age< -1||age>(kind==='rennes'?180:30);return {rows,raw:count,processed,source:src,archived};
}
if(typeof module!=='undefined'&&module.exports){module.exports={SOURCES,project,load,loadWithFallback,parseLyonSnapshot,parseNantesSnapshot,LYON_SNAPSHOT,NANTES_SNAPSHOT,site};return}
function init(){
 const map=window.CIMMap,menu=document.querySelector('#cimLayersMenu'),L=window.L;
 if(document.querySelector('#cimNewProgramsLayer'))return true;
 if(!map||!menu||!L)return false;
 const el=(tag,txt)=>{const e=document.createElement(tag);if(txt)e.textContent=txt;return e};
 const section=el('section');section.id='cimNewProgramsLayer';section.style.cssText='border-top:1px solid #dce4ee;margin-top:8px;padding:8px 0';
 const label=el('label'),check=el('input');check.type='checkbox';check.id='cimNewProgramsEnabled';label.append(check,document.createTextNode(' Programmes neufs (couverture locale)'));section.append(label);
 const body=el('div');body.hidden=true;body.style.cssText='padding:8px 0;font:12px/1.5 system-ui';section.append(body);
 const filter=el('select');filter.setAttribute('aria-label','Filtrer les programmes neufs');for(const [v,t] of [['all','Programmes récents recensés'],['BRS','Bail réel solidaire (Nantes et Lyon)'],['PSLA','Location-accession (Nantes)'],['rennes','Programmes Rennes (archives si ancienne source)']]){const o=el('option',t);o.value=v;filter.append(o)}body.append(filter);
 const status=el('p');status.setAttribute('role','status');body.append(status);
 const note=el('p','Couverture : accession abordable à Nantes Métropole et BRS à Lyon ; Rennes à consulter séparément si sa source est ancienne. Les archives ne sont pas des offres actuelles. Disponibilités et conditions à confirmer auprès du promoteur. Aucun prix ou avantage fiscal déduit. Ailleurs, absence de source qualifiée, pas absence de programmes.');body.append(note);
 for(const src of Object.values(SOURCES)){const a=el('a',src.label+' · '+src.license);a.href=src.page;a.target='_blank';a.rel='noopener';a.style.display='block';body.append(a)}
 const national=el('a','Chercher un logement BRS dans toute la France (BoRiS, service officiel)');national.href='https://boris.beta.gouv.fr/logements-brs-disponibles';national.target='_blank';national.rel='noopener';national.style.cssText='display:block;margin:8px 0;font-weight:700;color:#174e83';body.append(national);
 const refresh=el('button','Actualiser les programmes');refresh.type='button';body.append(refresh);menu.append(section);
 let results={},group=null,generation=0,errors=[];
 function clear(){if(group){map.removeLayer(group);group=null}}
 function render(){clear();if(!check.checked)return;const all=Object.values(results).flatMap(x=>x.rows);
 const f=filter.value,rows=all.filter(r=>f==='all'?!results[r.kind]?.archived:(f==='rennes'?r.kind==='rennes':r.access===f&&!results[r.kind]?.archived));
 const inView=rows.filter(r=>map.getBounds().contains([r.lat,r.lon]));
 status.textContent=(map.getZoom()<9?'Zoomez sur Rennes, Nantes ou Lyon pour voir les programmes. ':inView.length+' point(s) recensé(s) dans cette vue. ')+Object.values(results).map(x=>x.source.label+' : '+x.rows.length+' enregistrement'+(x.rows.length===1?'':'s')+' (source '+(x.processed.slice(0,10)||'date non renseignée')+').'+(x.archived?' Archive ancienne, exclue des programmes récents.':'')+(x.fallback?' Copie officielle vérifiée le '+x.collected.split('-').reverse().join('/')+' ; flux temporairement indisponible.':'')).join(' ')+(errors.length?' '+errors.join(' ; '):'');
 if(map.getZoom()<9)return;group=L.layerGroup().addTo(map);
 for(const r of inView){const box=el('div'),h=el('strong',r.name);box.append(h,el('p',[r.address,r.commune].filter(Boolean).join(' · ')));
 for(const t of [r.type,r.rooms,r.access,r.promoter,r.status,r.asOf?'État de la fiche : '+r.asOf:''].filter(Boolean))box.append(el('div',t));if(results[r.kind]?.archived)box.append(el('strong','Archive ancienne : ne constitue pas une offre actuelle.'));if(results[r.kind]?.fallback)box.append(el('small','Copie officielle vérifiée le '+results[r.kind].collected.split('-').reverse().join('/')+' ; flux temporairement indisponible.')); 
 if(r.website){let a=el('a','Consulter le promoteur');a.href=r.website;a.target='_blank';a.rel='noopener';box.append(a)}
 if(SOURCES[r.kind].sales){const a=el('a','Voir les offres de la Métropole');a.href=SOURCES[r.kind].sales;a.target='_blank';a.rel='noopener';a.style.display='block';box.append(a);}
 const a=el('a','Source : '+SOURCES[r.kind].label);a.href=SOURCES[r.kind].page;a.target='_blank';a.rel='noopener';a.style.display='block';box.append(a,el('small','Disponibilité non vérifiée ; conditions auprès du promoteur.'));
 L.circleMarker([r.lat,r.lon],{radius:8,color:'#fff',weight:2,fillColor:'#773c98',fillOpacity:1,className:'cim-new-program'}).bindTooltip(r.name).bindPopup(box).addTo(group)}
 }
 async function start(){const token=++generation;results={};errors=[];clear();status.textContent='Recherche dans les sources officielles…';await Promise.all(Object.keys(SOURCES).map(async kind=>{try{const x=await loadWithFallback(kind);if(token!==generation||!check.checked)return;results[kind]=x}catch(e){if(token!==generation||!check.checked)return;errors.push(SOURCES[kind].label+' : données temporairement indisponibles');}}));if(token===generation&&check.checked)render();}
 check.addEventListener('change',()=>{body.hidden=!check.checked;if(check.checked)start();else{generation++;clear()}});
 refresh.addEventListener('click',start);filter.addEventListener('change',render);map.on('moveend',render);
 return true;
}
let observer=null,timer=null;
function boot(){if(init()){observer?.disconnect();if(timer)clearTimeout(timer);observer=null;return true}return false}
if(!boot()&&typeof MutationObserver==='function'){observer=new MutationObserver(boot);observer.observe(document.documentElement,{childList:true,subtree:true});timer=setTimeout(()=>{observer?.disconnect();observer=null;},30000);}
window.addEventListener('cim:ready',boot);document.addEventListener('DOMContentLoaded',boot);
})();
