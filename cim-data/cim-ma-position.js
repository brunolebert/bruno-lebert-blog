(()=>{'use strict';
function position(raw){const c=raw?.coords;if(!c||!Number.isFinite(c.latitude)||!Number.isFinite(c.longitude)||!Number.isFinite(c.accuracy)||c.latitude<-85||c.latitude>85||Math.abs(c.longitude)>180||c.accuracy<0||c.accuracy>20000000)throw Error('Position inexploitable');return {lat:c.latitude,lon:c.longitude,accuracy:Math.max(1,c.accuracy)};}
function zoom(accuracy){return Math.max(3,Math.min(17,Math.floor(17-Math.log2(Math.max(1,accuracy/40)))));}
function errorMessage(code){return code===1?'Localisation refusée. Autorisez-la dans votre navigateur ou recherchez une adresse.':code===3?'Position introuvable dans le délai. Réessayez ou recherchez une adresse.':'Position indisponible. Réessayez ou recherchez une adresse.';}
if(typeof module!=='undefined'&&module.exports){module.exports={position,zoom,errorMessage};return;}
const btn=document.getElementById('cimLocateMe'),status=document.getElementById('cimLocateStatus');if(!btn||!status)return;
let marker=null,circle=null,seq=0,localReset=false,timer=0,currentMap=null;
const help=document.createElement('div');help.id='cimLocateHelp';help.hidden=true;help.setAttribute('aria-label','Aide à la localisation');
const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Comment autoriser ?';details.append(summary);
const instructions=document.createElement('p');instructions.textContent='Autorisez la position pour ce site uniquement. Si elle est déjà autorisée, vérifiez le service de localisation de votre appareil. Vous pouvez aussi rechercher une adresse.';
const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const safari=/Safari/.test(navigator.userAgent)&&!/CriOS|FxiOS|EdgiOS|Chrome|Chromium|Android/.test(navigator.userAgent);
if(ios&&safari)instructions.textContent='Safari : menu de la page, Réglages du site web, Position, Autoriser pour ce site uniquement. Si déjà autorisé, vérifiez Réglages iPhone ou iPad, Confidentialité et sécurité, Service de localisation, Sites web Safari. Les autorisations par site restent distinctes.';
else if(/Android/.test(navigator.userAgent))instructions.textContent='Android : ouvrez les informations ou autorisations du site à côté de son adresse, puis Position, Autoriser pour ce site uniquement. Si déjà autorisé, vérifiez le service de localisation de votre appareil.';
details.append(instructions);const close=document.createElement('button');close.type='button';close.setAttribute('aria-label','Fermer l’aide à la localisation');close.textContent='×';close.addEventListener('click',()=>{help.hidden=true;status.hidden=true;details.open=false;btn.focus();});help.append(details,close);status.after(help);
function tell(message,kind,permissionDenied=false){clearTimeout(timer);status.textContent=message;status.hidden=!message;status.dataset.state=kind||'';help.hidden=!permissionDenied;details.open=false;if(!permissionDenied&&(kind==='ready'||kind==='error'))timer=setTimeout(()=>{status.hidden=true;},10000);}
function stop(){seq++;btn.disabled=false;btn.removeAttribute('aria-busy');}
function remove(){if(marker){marker.remove();marker=null;}if(circle){circle.remove();circle=null;}}
function reset(){if(localReset)return;stop();remove();tell('','');}
function render(p,mine){if(mine!==seq)return;const map=window.CIMMap;if(!map||!window.L){stop();tell('Carte en cours de chargement. Réessayez.','error');return;}let v;try{v=position(p);}catch{stop();tell('Position trop imprécise ou inexploitable. Recherchez une adresse.','error');return;}
 localReset=true;try{window.dispatchEvent(new CustomEvent('cim:reset-selection'));}finally{localReset=false;}
 document.body.classList.remove('cim-home-national');document.body.classList.add('cim-map-exploring');window.CIM328Volets?.show('left',false);window.CIM328Volets?.show('right',false);remove();currentMap=map;map.stop();
 const center=[v.lat,v.lon];circle=L.circle(center,{radius:v.accuracy,color:'#1266d0',weight:2,fillColor:'#73a7f2',fillOpacity:.13,interactive:false,className:'cim-gps-accuracy'}).addTo(map);
 marker=L.circleMarker(center,{radius:7,color:'#fff',weight:2,fillColor:'#1266d0',fillOpacity:1,interactive:false,className:'cim-gps-marker'}).addTo(map);
 const apply=()=>{if(mine!==seq||!marker||currentMap!==map)return;map.invalidateSize({pan:false,debounceMoveend:true});map.setView(center,zoom(v.accuracy),{animate:false});};
 apply();requestAnimationFrame(()=>requestAnimationFrame(apply));btn.disabled=false;btn.removeAttribute('aria-busy');tell('Votre position · précision estimée ±'+Math.round(v.accuracy)+' m. Touchez une parcelle pour l’étudier.','ready');}
btn.addEventListener('click',()=>{if(!navigator.geolocation||!window.isSecureContext){tell('Localisation indisponible sur cet appareil. Recherchez une adresse.','error');return;}if(!window.CIMMap){tell('Carte en cours de chargement. Réessayez.','error');return;}const mine=++seq;btn.disabled=true;btn.setAttribute('aria-busy','true');tell('Recherche de votre position…','loading');try{navigator.geolocation.getCurrentPosition(p=>render(p,mine),e=>{if(mine!==seq)return;stop();tell(errorMessage(e?.code),'error',e?.code===1);},{enableHighAccuracy:true,maximumAge:15000,timeout:12000});}catch{stop();tell(errorMessage(2),'error');}});
window.addEventListener('cim:reset-selection',reset);
for(const event of ['cim:address-selected','cim:territory-selected','cim:parcel-requested'])window.addEventListener(event,()=>{if(btn.getAttribute('aria-busy')==='true'&&!localReset){stop();tell('','');}});
})();
