(()=>{
'use strict';
const el=(tag,text)=>{const a=document.createElement(tag);if(text!=null)a.textContent=text;return a;};
function pointOf(address,parcel){
 const obj=parcel||address;if(!obj||[obj.longitude,obj.latitude].some(v=>v==null||typeof v==='string'&&!v.trim()||typeof v==='boolean'))return null;
 const p=[Number(obj.longitude),Number(obj.latitude)];return p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<85?p:null;
}
function distanceLabel(m){
 if(!Number.isFinite(m)||m<0)return '';
 if(m<10)return 'moins de 10 m';
 if(m<1000)return Math.round(m/10)*10+' m';
 return (Math.round(m/100)/10).toLocaleString('fr-FR')+' km';
}
if(typeof module!=='undefined'&&module.exports){module.exports={pointOf,distanceLabel};return;}
function sourceLink(p){
 const a=el('a','Source : Insee – Base permanente des équipements');a.href='https://www.insee.fr/fr/statistiques/8217525';a.target='_blank';a.rel='noopener noreferrer';a.style.cssText='display:block;color:#1263ad;margin-top:8px;font-size:12px';p.append(a);
}
function mountQpv(parent,point,parcel,isCurrent){
 if(!window.CIMQpv?.nearby)return;
 const d=el('details');d.dataset.cimQpvProximite='';d.style.cssText='border-top:1px solid #d5e0eb;margin:10px 0;padding-top:8px';
 const summary=el('summary','Quartiers prioritaires (QPV)');summary.style.cssText='font-size:13px;font-weight:700;cursor:pointer;padding:7px 0;min-height:32px';
 const out=el('div');out.setAttribute('aria-live','polite');d.append(summary,out);parent.append(d);
 let done=false,seq=0;
 const source=()=>{const a=el('a','ANCT · contours QPV, édition publiée en janvier 2026');a.href='https://www.data.gouv.fr/datasets/quartiers-prioritaires-de-la-politique-de-la-ville-qpv';a.target='_blank';a.rel='noopener noreferrer';a.style.cssText='display:block;color:#1263ad;margin-top:8px;font-size:12px';out.append(a);};
 async function render(){const mine=++seq;d.dataset.state='loading';out.replaceChildren(el('p','Recherche des périmètres dans un rayon de 3 km…'));
  try{
   const rows=await window.CIMQpv.nearby(point,3000);
   if(mine!==seq||!isCurrent()||!d.isConnected||!d.open)return;
   out.replaceChildren();
   if(!rows.length)out.append(el('p','Aucun périmètre QPV recensé à moins de 3 km dans ce référentiel.'));
   for(const r of rows.slice(0,5)){
    const row=el('p');row.style.cssText='font-size:13px;padding:7px 0;margin:0;border-bottom:1px solid #dbe5ed';row.append(el('strong',r.name||'Quartier prioritaire'),el('br'),document.createTextNode(r.boundary?'Au niveau de la limite du périmètre':r.inside?'Point de référence à l’intérieur du périmètre':distanceLabel(r.metres)+' du périmètre'));out.append(row);
    row.dataset.qpvCode=r.code;row.dataset.metres=String(Math.round(r.metres));
   }
   if(rows.length>5)out.append(el('small',rows.length+' périmètres recensés au total dans le rayon ; les cinq plus proches sont affichés.'));
   out.append(el('p',(parcel?'Calcul depuis le point de référence de la parcelle, pas de toute sa surface. ':'Calcul depuis les coordonnées de l’adresse. ')+'Distance approximative à vol d’oiseau jusqu’au contour. Ce repère cartographique ne détermine pas une éligibilité à une aide ou un avantage fiscal.'));source();d.dataset.state='ready';done=true;
  }catch(e){if(mine!==seq||!isCurrent()||!d.isConnected||!d.open)return;out.replaceChildren(el('p','Périmètres temporairement indisponibles. Fermez puis rouvrez le volet pour réessayer.'));source();d.dataset.state='error';}
 }
 d.addEventListener('toggle',()=>{if(d.open&&!done)render();else if(!d.open)seq++;});
}
function mount(parent,{address,parcel},isCurrent){
 const point=pointOf(address,parcel);if(!point||!window.CIMBpe?.nearestAt)return;
 const d=el('details');d.dataset.cimProximite='';d.style.cssText='border-top:1px solid #d5e0eb;margin:12px 0;padding-top:10px;color:#294968';
 const s=el('summary','Équipements et environnement à proximité');s.style.cssText='font-size:14px;font-weight:700;cursor:pointer;padding:7px 0;min-height:32px';d.append(s);
 const intro=el('p',parcel?'Autour du point de référence de la parcelle.':'Autour de l’adresse sélectionnée.');intro.style.cssText='font-size:12px;line-height:1.45;margin:5px 0';d.append(intro);
 const l=el('label','Rayon : ');l.style.cssText='display:block;font-size:13px;font-weight:700;margin:7px 0';
 const select=el('select');select.setAttribute('aria-label','Rayon des équipements');select.style.cssText='min-height:40px;padding:6px;border:1px solid #94adc5;background:white;color:#193e60;border-radius:6px;font-size:14px';
 for(const [v,t] of [[500,'500 m'],[1000,'1 km'],[3000,'3 km']]){const o=el('option',t);o.value=String(v);select.append(o);}select.value='1000';l.append(select);d.append(l);
 const out=el('div');out.setAttribute('aria-live','polite');out.dataset.proximiteResult='';d.append(out);
 let seq=0,loaded=null;
 async function render(){
  const mine=++seq,radius=Number(select.value);loaded=null;d.dataset.state='loading';delete d.dataset.radius;out.replaceChildren(el('p','Recherche dans les équipements recensés…'));
  try{
   const result=await window.CIMBpe.nearestAt(point,radius);
   if(mine!==seq||!isCurrent()||!d.isConnected||!d.open)return;
   out.replaceChildren();
   if(!result.covered){out.append(el('p','Données cartographiques non disponibles dans ce secteur.'));d.dataset.state='uncovered';d.dataset.radius=String(radius);sourceLink(out);loaded=radius;return;}
   const list=el('dl');list.style.cssText='margin:10px 0;font-size:13px;line-height:1.35';
   for(const row of result.nearest){
    const wrapper=el('div');wrapper.style.cssText='display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px 8px;padding:8px 0;border-bottom:1px solid #dbe5ed';
    const title=el('dt',row.label);title.style.fontWeight='700';
    const metric=el('dd',row.point?distanceLabel(row.point.metres):'Non repéré');metric.style.cssText='margin:0;text-align:right;font-weight:'+(row.point?'700':'400');if(row.point)metric.dataset.metres=String(Math.round(row.point.metres));
    wrapper.append(title,metric);
    if(row.point?.name){const name=el('dd',row.point.name);name.style.cssText='grid-column:1/-1;margin:0;font-size:12px;overflow-wrap:anywhere';wrapper.append(name);}
    list.append(wrapper);
   }
   out.append(list);
   const desc=el('p','Distances approximatives à vol d’oiseau, pas des temps de trajet. Les équipements non repérés peuvent exister : couverture et date des sources variables. Les gares désignent les gares ferroviaires, pas tous les arrêts de bus ou métro. '+result.edition+'.');desc.style.cssText='font-size:12px;line-height:1.45;margin:8px 0';out.append(desc);sourceLink(out);d.dataset.state='ready';d.dataset.radius=String(radius);loaded=radius;
  }catch(e){if(mine!==seq||!isCurrent()||!d.isConnected||!d.open)return;out.replaceChildren(el('p','Liste temporairement indisponible. Réessayez en fermant puis en rouvrant ce volet.'));sourceLink(out);d.dataset.state='error';}
 }
 d.addEventListener('toggle',()=>{if(d.open&&loaded!==Number(select.value))render();else if(!d.open)seq++;});
 select.addEventListener('change',()=>{if(d.open)render();});
 mountQpv(d,point,parcel,isCurrent);
 window.CIMTransport?.mount(d,point,Boolean(parcel),isCurrent);
 window.CIMTransitLocal?.mount(d,point,Boolean(parcel),isCurrent);
 parent.append(d);
}
window.CIMProximite={mount};
})();
