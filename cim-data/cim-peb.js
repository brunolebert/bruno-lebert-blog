/* PEB DGAC : consultation volontaire du service IGN, sans stockage de géométries. */
(()=>{'use strict';
const SERVICE='https://data.geopf.fr/wms-v/ows',LAYER='dgac_peb_plan_wmsv',SOURCE='https://cartes.gouv.fr/rechercher-une-donnee/dataset/DGAC_Plan_d_Exposition_au_Bruit_PEB',LEGEND=SERVICE+'?service=WMS&version=1.3.0&request=GetLegendGraphic&format=image%2Fpng&width=20&height=20&layer='+LAYER;
const zoneLabels={A:'Exposition très forte',B:'Exposition forte',C:'Exposition modérée',D:'Exposition plus faible'};
function validPoint(p){return Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<179.98&&Math.abs(p[1])<89.98;}
function query(point){
 if(!validPoint(point))throw Error('Point non valide');
 const [lon,lat]=point,d=.01;
 return SERVICE+'?'+new URLSearchParams({service:'WMS',version:'1.1.1',request:'GetFeatureInfo',layers:LAYER,query_layers:LAYER,styles:'',srs:'EPSG:4326',bbox:[lon-d,lat-d,lon+d,lat+d].join(','),width:'101',height:'101',x:'50',y:'50',format:'image/png',info_format:'application/json',feature_count:'20'});
}
function ring(p,r){if(!Array.isArray(r)||r.length<4||r.some(x=>!validPoint(x.slice(0,2))))throw Error('Contour invalide');let inside=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const [x,y]=r[i],[a,b]=r[j];const cross=(p[0]-x)*(b-y)-(p[1]-y)*(a-x);if(Math.abs(cross)<1e-12&&p[0]>=Math.min(x,a)-1e-10&&p[0]<=Math.max(x,a)+1e-10&&p[1]>=Math.min(y,b)-1e-10&&p[1]<=Math.max(y,b)+1e-10)return 'boundary';if((y>p[1])!==(b>p[1])&&p[0]<(a-x)*(p[1]-y)/(b-y)+x)inside=!inside;}return inside?'inside':'outside';}
function geometryContains(p,g){if(!validPoint(p)||!['Polygon','MultiPolygon'].includes(g?.type))throw Error('Géométrie non valide');const polygons=g.type==='Polygon'?[g.coordinates]:g.coordinates;if(!Array.isArray(polygons)||!polygons.length)throw Error('Contour absent');let boundary=false;for(const poly of polygons){if(!Array.isArray(poly)||!poly.length)throw Error('Contour absent');const outer=ring(p,poly[0]);if(outer==='outside')continue;if(outer==='boundary'){boundary=true;continue;}let excluded=false;for(const hole of poly.slice(1)){const h=ring(p,hole);if(h==='inside'){excluded=true;break;}if(h==='boundary'){boundary=true;excluded=true;break;}}if(!excluded)return 'inside';}return boundary?'boundary':'outside';}
function result(d,point){
 if(d?.type!=='FeatureCollection'||!Array.isArray(d.features)||d.features.length!==d.numberReturned||d.numberReturned>=20)throw Error('Réponse incomplète');
 const rows=[],seen=new Set();let uncertain=false;
 for(const f of d.features){const p=f.properties;if(!p||!Object.prototype.hasOwnProperty.call(zoneLabels,p.zone)||typeof p.nom!=='string'||!p.nom.trim()||!/^[A-Z0-9]{4}$/.test(p.code_oaci||''))throw Error('Zone non qualifiée');const state=geometryContains(point,f.geometry);if(state!=='inside'){uncertain=true;continue;}
  const k=p.code_oaci+'|'+p.zone;if(seen.has(k))continue;seen.add(k);rows.push({zone:p.zone,name:p.nom.trim(),airport:p.code_oaci,date:/^\d{4}-\d{2}-\d{2}/.test(p.date_arret||'')?p.date_arret.slice(0,10):null});
 }
 return {rows,uncertain};
}
if(typeof module!=='undefined'&&module.exports){module.exports={query,geometryContains,result,zoneLabels,SERVICE,LAYER,LEGEND};return;}
const el=(tag,t)=>{const a=document.createElement(tag);if(t)a.textContent=t;return a;};
function mount(parent,{point}){if(!validPoint(point)||parent.querySelector('[data-cim-peb-point]'))return;
 const box=el('section');box.dataset.cimPebPoint='';box.style.cssText='border-top:1px solid #d5e0eb;margin-top:8px;padding-top:8px';const button=el('button','Vérifier le plan d’exposition au bruit aérien');button.type='button';button.style.cssText='display:block;width:100%;min-height:44px;background:white;color:#1468ab;border:1px solid #b1c6dc;border-radius:8px;font-weight:650;cursor:pointer';const out=el('div');out.hidden=true;box.append(button,out);parent.append(box);
 button.onclick=async()=>{button.disabled=true;out.hidden=false;out.replaceChildren(el('p','Recherche…'));box.dataset.state='loading';const ctl=typeof AbortController==='function'?new AbortController():null;let timer;
 try{const response=await Promise.race([fetch(query(point),{...(ctl?{signal:ctl.signal}:{}),credentials:'omit'}),new Promise((_,reject)=>{timer=setTimeout(()=>{ctl?.abort();reject(Error('Délai source dépassé'));},16000);})]);if(!response.ok||Number(response.headers.get('Content-Length')||0)>1000000)throw Error('Source indisponible');let size=0,text='';if(response.body?.getReader&&typeof TextDecoder==='function'){const reader=response.body.getReader(),dec=new TextDecoder();for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1000000){await reader.cancel();throw Error('Réponse volumineuse');}text+=dec.decode(value,{stream:true});}text+=dec.decode();}else{text=await response.text();if(text.length>1000000)throw Error('Réponse volumineuse');}
  const d=result(JSON.parse(text),point);if(!box.isConnected)return;out.replaceChildren();
  if(d.rows.length)for(const r of d.rows){out.append(el('strong','Zone '+r.zone+' · '+zoneLabels[r.zone]),el('p',r.name+(r.date?' · arrêté du '+r.date.split('-').reverse().join('/'):' · date non renseignée')));}
  if(d.uncertain)out.append(el('p','Un contour proche ou une limite a été remonté ; position à confirmer sur le plan officiel.'));
  else if(!d.rows.length)out.append(el('p','Aucune zone PEB remontée au point sélectionné.'));
  out.append(el('small','Plan réglementaire DGAC au point choisi, pas une mesure de bruit, ni un état réglementaire complet. Un résultat vide ne garantit pas l’absence de nuisances.'));box.dataset.state='ready';
 }catch(e){if(box.isConnected){out.replaceChildren(el('p','Source temporairement indisponible ou réponse incomplète. Aucun résultat n’est déduit.'));box.dataset.state='error';}}
 finally{clearTimeout(timer);if(box.isConnected){const a=el('a','Consulter le plan officiel DGAC / IGN');a.href=SOURCE;a.target='_blank';a.rel='noopener noreferrer';a.style.cssText='display:block;margin:6px 0;color:#1263ad';out.append(a);button.disabled=false;}}};
}
function install(){const map=window.CIMMap,menu=document.getElementById('cimLayersMenu');if(!map||!menu||!window.L)return false;if(menu.querySelector('[data-cim-peb-control]'))return true;
 const group=el('div');group.dataset.cimPebControl='';group.style.cssText='border-top:1px solid #dce4ee;margin-top:8px;padding-top:8px';const label=el('label');label.style.cssText='display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:650';const box=el('input');box.type='checkbox';box.style.cssText='width:16px;height:16px;flex:none';label.append(box,el('span','Bruit aérien (PEB)'));const status=el('div','Couche désactivée');status.style.cssText='font-size:11px;color:#516579;margin:4px 0';const legend=el('div');legend.hidden=true;const caption=el('small','Zones A à D · DGAC / IGN. Aucune couleur ne garantit pas l’absence de bruit.');const img=el('img');img.alt='Légende officielle des zones A, B, C et D';img.width=34;img.height=80;img.style.cssText='display:block;max-width:100%;margin:4px 0';legend.append(img,caption);group.append(label,status,legend);menu.append(group);
 const pane=map.createPane('cimPeb');pane.style.zIndex=385;pane.style.pointerEvents='none';let layer=null,errors=false;
 function sync(){const on=box.checked&&map.getZoom()>=10;if(!on){if(layer&&map.hasLayer(layer))map.removeLayer(layer);legend.hidden=true;img.removeAttribute('src');status.textContent=box.checked?'Zoomez sur une ville pour afficher les PEB.':'Couche désactivée';group.dataset.state='off';return;}
  if(!layer){layer=L.tileLayer.wms(SERVICE,{layers:LAYER,format:'image/png',transparent:true,version:'1.1.1',pane:'cimPeb',opacity:.60,minZoom:10,updateWhenIdle:true,keepBuffer:1,attribution:'DGAC / IGN – PEB'});layer.on('loading',()=>{errors=false;status.textContent='Chargement…';group.dataset.state='loading';});layer.on('tileerror',()=>{errors=true;status.textContent='Certaines tuiles non disponibles.';group.dataset.state='error';});layer.on('load',()=>{status.textContent=errors?'Affichage partiel, source indisponible.':'Carte officielle affichée.';group.dataset.state=errors?'error':'ready';});}
  if(!map.hasLayer(layer)){errors=false;status.textContent='Chargement…';group.dataset.state='loading';layer.addTo(map);}legend.hidden=false;if(!img.hasAttribute('src'))img.src=LEGEND;
 }
 box.addEventListener('change',sync);map.on('zoomend',sync);return true;}
window.CIMPEB={mount};if(!install()){const observer=new MutationObserver(()=>{if(install())observer.disconnect();});observer.observe(document.body||document.documentElement,{childList:true,subtree:true});window.addEventListener('cim:ready',()=>{if(install())observer.disconnect();});setTimeout(()=>observer.disconnect(),20000);}
})();
