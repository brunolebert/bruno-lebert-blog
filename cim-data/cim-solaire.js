(function(){
"use strict";
const R=Math.PI/180,clamp=x=>Math.max(-1,Math.min(1,x)),deg=x=>x/R;
function position(date,lat,lon){
 const year=date.getUTCFullYear(),day=(Date.UTC(year,date.getUTCMonth(),date.getUTCDate())-Date.UTC(year,0,1))/86400000+1,days=(Date.UTC(year+1,0,1)-Date.UTC(year,0,1))/86400000;
 const h=date.getUTCHours()+date.getUTCMinutes()/60+date.getUTCSeconds()/3600,g=2*Math.PI/days*(day-1+(h-12)/24);
 const eq=229.18*(.000075+.001868*Math.cos(g)-.032077*Math.sin(g)-.014615*Math.cos(2*g)-.040849*Math.sin(2*g));
 const decl=.006918-.399912*Math.cos(g)+.070257*Math.sin(g)-.006758*Math.cos(2*g)+.000907*Math.sin(2*g)-.002697*Math.cos(3*g)+.00148*Math.sin(3*g);
 const ha=((((h*60+eq+4*lon)%1440+1440)%1440)/4-180)*R,f=lat*R;
 const altitude=deg(Math.asin(clamp(Math.sin(f)*Math.sin(decl)+Math.cos(f)*Math.cos(decl)*Math.cos(ha))));
 const azimuth=(deg(Math.atan2(Math.sin(ha),Math.cos(ha)*Math.sin(f)-Math.tan(decl)*Math.cos(f)))+180)%360;
 return {altitude,azimuth};
}
function local(t){const f=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});return Object.fromEntries(f.formatToParts(t).filter(p=>p.type!=='literal').map(p=>[p.type,+p.value]));}
function paris(date,min){const [y,m,d]=date.split('-').map(Number),h=Math.floor(min/60),n=min%60,want=Date.UTC(y,m-1,d,h,n);let t=want;for(let i=0;i<4;i++){const p=local(new Date(t));const wall=Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute);if(wall===want)return new Date(t);t+=want-wall;}return null;}
function dayPath(date,lat,lon){const points=[];for(let i=0;i<1440;i+=5){const t=paris(date,i);if(!t)continue;const p=position(t,lat,lon);points.push({...p,minute:i,daylight:p.altitude>=-.833});}const light=points.filter(p=>p.daylight);return {points,light,rise:light[0],set:light[light.length-1],peak:light.reduce((a,b)=>!a||a.altitude<b.altitude?b:a,null)};}
const fmt=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
if(typeof module!=='undefined'&&module.exports){module.exports={position,paris,dayPath};return;}
if(window.CIMSolarReady)return;window.CIMSolarReady=true;
function init(){const map=window.CIMMap,L=window.L,menu=document.querySelector('#cimLayersMenu');if(!map||!L||!menu||document.querySelector('#cimSolarLayer'))return;
 const section=document.createElement('section');section.id='cimSolarLayer';section.style.cssText='border-top:1px solid #dce4ee;margin-top:8px;padding:8px 0';
 const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.id='cimSunEnabled';label.append(check,document.createTextNode(' Course du soleil'));section.append(label);
 const body=document.createElement('div');body.hidden=true;body.style.cssText='margin-top:8px;display:grid;gap:6px;max-width:235px';body.style.display='none';section.append(body);
 const day=document.createElement('input');day.type='date';day.setAttribute('aria-label','Date de simulation solaire');const today=local(new Date());day.value=[today.year,String(today.month).padStart(2,'0'),String(today.day).padStart(2,'0')].join('-');day.min='1901-01-01';day.max='2099-12-31';
 const time=document.createElement('input');time.type='range';time.min=0;time.max=1439;time.step=1;time.value=720;time.setAttribute('aria-label','Heure de simulation solaire');const clock=document.createElement('span');
 const stepper=document.createElement('div');stepper.style.cssText='display:flex;align-items:center;gap:6px';const step=(delta)=>{const b=document.createElement('button');b.type='button';b.textContent=delta<0?'−30 min':'+30 min';b.setAttribute('aria-label',delta<0?'Reculer de 30 minutes':'Avancer de 30 minutes');b.style.cssText='min-height:36px;padding:5px;border:1px solid #b9c9d7;border-radius:7px;background:#edf5fb;color:#174e83;font-size:12px';b.addEventListener('click',()=>{time.value=String(Math.max(0,Math.min(1439,Number(time.value)+delta)));time.dispatchEvent(new Event('input',{bubbles:true}));});return b;};time.style.minWidth='0';time.style.flex='1';stepper.append(step(-30),time,step(30));
 const status=document.createElement('div');status.setAttribute('role','status');status.style.cssText='font-size:12px;line-height:1.55';
 const details=document.createElement('details'),head=document.createElement('summary');head.textContent='Méthode et limites';details.append(head);const desc=document.createElement('small');desc.textContent='Position solaire géométrique approximative, heure de Paris, horizon libre. Le lever/coucher approché tient compte d’une réfraction standard. La vue 3D propose en option une simulation d’ombres au sol sur terrain horizontal. Aucun calcul de relief, de végétation ni d’ensoleillement du logement. ';const link=document.createElement('a');link.textContent='Équations NOAA';link.href='https://www.gml.noaa.gov/grad/solcalc/solareqns.PDF';link.target='_blank';link.rel='noopener';desc.append(link);details.append(desc);
 const three=document.createElement('button');three.type='button';three.textContent='Ouvrir la carte 3D';three.style.cssText='padding:8px;border:1px solid #bbcad8;border-radius:6px;background:#edf5fb;color:#173b61;font-weight:700;cursor:pointer';body.append(three,day,clock,stepper,status,details);menu.insertBefore(section,menu.querySelector('#cimPublicLayers'));
 let group=null,anchor=null;
 function point(a,bearing,m){const br=bearing*R,la=a.lat*R,lo=a.lng*R,d=m/6371000;const la2=Math.asin(Math.sin(la)*Math.cos(d)+Math.cos(la)*Math.sin(d)*Math.cos(br));const lo2=lo+Math.atan2(Math.sin(br)*Math.sin(d)*Math.cos(la),Math.cos(d)-Math.sin(la)*Math.sin(la2));return [deg(la2),deg(lo2)];}
 function clear(){if(group){map.removeLayer(group);group=null;}}
 function render(){clear();if(!check.checked)return;const a=anchor||map.getCenter(),d=day.value,min=Number(time.value),t=paris(d,min);clock.textContent=fmt(min)+' · heure de Paris';if(!t||!d||!Number.isFinite(a.lat)||!Number.isFinite(a.lng)){status.textContent='Date ou heure non disponible.';return;}if(Math.abs(a.lat)>72){status.textContent='Calcul hors périmètre de précision retenu.';return;}
 const s=position(t,a.lat,a.lng),p=dayPath(d,a.lat,a.lng);const dist=Math.max(80,Math.min(1000,map.distance(map.getCenter(),map.containerPointToLatLng([map.getSize().x/2+65,map.getSize().y/2]))));
 group=L.layerGroup().addTo(map);const ray=(v,color,dash,title)=>{if(!v)return;L.polyline([[a.lat,a.lng],point(a,v.azimuth,dist)],{color,weight:3,dashArray:dash,interactive:true}).bindTooltip(title).addTo(group);};
 ray(p.rise,'#92400e','4 5','Lever '+(p.rise?fmt(p.rise.minute):''));ray(p.set,'#92400e','4 5','Coucher '+(p.set?fmt(p.set.minute):''));if(s.altitude>=0)ray(s,'#c2410c',null,'Soleil · '+Math.round(s.altitude)+'° au-dessus de l’horizon');
 if(p.light.length>1)L.polyline(p.light.map(v=>point(a,v.azimuth,dist)),{color:'#b45309',weight:3,dashArray:'2 4',interactive:false}).addTo(group);
 const compass=['N','NE','E','SE','S','SO','O','NO'][Math.round(s.azimuth/45)%8];status.textContent=(anchor?'Adresse sélectionnée : ':'Centre de la carte : ')+(p.rise&&p.set?'Lever ~'+fmt(p.rise.minute)+' · Coucher ~'+fmt(p.set.minute)+' · ':'')+(s.altitude>=0?'Soleil '+compass+' à '+Math.round(s.altitude)+'°':'Soleil sous l’horizon')+'. Trajectoire indicative, pas ombres réelles.';
 }
 function open3D(){if(!window.CIMSolar3D)return;const a=anchor||map.getCenter();if(!anchor&&map.getZoom()<14){status.textContent='Zoomez sur un quartier ou recherchez une adresse pour ouvrir la carte 3D.';return;}window.CIMSolar3D.open({lat:a.lat,lon:a.lng,date:day.value,minute:Number(time.value),dayPath,position,localTime:paris,returnFocus:three,onChange:(d,m)=>{day.value=d;time.value=m;render();}});}three.addEventListener('click',open3D);check.addEventListener('change',()=>{body.hidden=!check.checked;body.style.display=check.checked?'grid':'none';render();if(check.checked)open3D();else window.CIMSolar3D?.close();});for(const e of [day,time])e.addEventListener('input',render);map.on('moveend zoomend',render);
 window.addEventListener('cim:address-selected',e=>{const a=e.detail?.address;anchor=a&&Number.isFinite(a.latitude)&&Number.isFinite(a.longitude)?L.latLng(a.latitude,a.longitude):null;render();});
 window.addEventListener('cim:parcel-requested',e=>{const a=e.detail;anchor=a&&Number.isFinite(a.latitude)&&Number.isFinite(a.longitude)?L.latLng(a.latitude,a.longitude):null;render();});
 window.addEventListener('cim:reset-selection',()=>{window.CIMSolar3D?.close();anchor=null;render();});window.addEventListener('cim:territory-selected',()=>{anchor=null;render();});
 document.addEventListener('click',e=>{if(e.target?.id==='cimResetLayers'){window.CIMSolar3D?.close();check.checked=false;body.hidden=true;body.style.display='none';clear();}});
}
if(window.CIMMap)init();window.addEventListener('cim:ready',init);document.addEventListener('DOMContentLoaded',init);
})();