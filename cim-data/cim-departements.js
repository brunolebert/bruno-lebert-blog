(()=>{
'use strict';
const colors=['#15966c','#65c044','#f0db35','#f39a35','#dc514d'];
function val(row,kind){return row?.[kind==='Maison'?2:1]?.[2]??null;}
function ranges(rows,kind){
 const values=Object.values(rows).map(r=>val(r,kind)).filter(v=>Number.isFinite(v)&&v>0).sort((a,b)=>a-b);
 const cuts=[];for(let i=1;i<5;i++){const x=values[Math.floor(values.length*i/5)];if(Number.isFinite(x)&&x>values[0]&&(!cuts.length||x>cuts[cuts.length-1]))cuts.push(x);}
 return {cuts,n:values.length};
}
function colorFor(value,cuts){if(!Number.isFinite(value)||value<=0)return '#9ca3af';const i=cuts.findIndex(x=>value<x);return colors[i===-1?cuts.length:i];}
function validate(data,geo){
 if(data?.schema!=='cim-dvf-departements-1'||data.threshold!==30||data.source!=='https://www.data.gouv.fr/datasets/statistiques-dvf'||!/^20\d\d-\d\d-\d\d$/.test(data.period_start)||!/^20\d\d-\d\d-\d\d$/.test(data.period_end)||data.period_start>=data.period_end||!data.rows||Object.keys(data.rows).length!==101||!Array.isArray(data.national)||data.national.length!==2)throw Error('Repères départementaux invalides');
 function metric(x){return Array.isArray(x)&&x.length===3&&x.every(v=>v===null||Number.isInteger(v)&&v>0)&&(!x[0]||x[0]>=30||x[1]===null&&x[2]===null)&&(x[0]!==null||x[1]===null&&x[2]===null)&&x.slice(1).every(v=>v===null||v<=100000);}
 if(!data.national.every(metric)||Object.entries(data.rows).some(([code,r])=>!/^(?:[0-9]{2,3}|2[AB])$/.test(code)||!Array.isArray(r)||r.length!==3||typeof r[0]!=='string'||!r[0]||!metric(r[1])||!metric(r[2])))throw Error('Données départementales invalides');
 if(geo?.type!=='FeatureCollection'||!Array.isArray(geo.features)||geo.features.length<101)throw Error('Contours départementaux invalides');
 const codes=geo.features.map(f=>String(f.properties?.code||''));if(new Set(codes).size!==codes.length||Object.keys(data.rows).some(k=>!codes.includes(k))||geo.features.some(f=>!['Polygon','MultiPolygon'].includes(f.geometry?.type)))throw Error('Contours départementaux incomplets');
 return true;
}
if(typeof module!=='undefined'&&module.exports){module.exports={ranges,colorFor,val,validate};return;}
const nf=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:0});
function el(tag,txt){const x=document.createElement(tag);if(txt!=null)x.textContent=txt;return x;}
const fmt=x=>x==null?'Non renseigné':nf.format(x)+' €/m²';
const date=x=>String(x).split('-').reverse().join('/');
let map=null,box=null,legend=null,note=null,layer=null,cached=null,promise=null,kindNow=null,seq=0,shown=false;
const attr='Contours administratifs data.gouv.fr, IGN / OSM (ODbL)';
function hide(){seq++;if(layer&&map?.hasLayer(layer))map.removeLayer(layer);if(shown){map?.attributionControl?.removeAttribution(attr);shown=false;}if(legend)legend.hidden=true;if(note)note.textContent=box?.checked&&map?.getZoom()>7?'Visible à l’échelle de France : utilisez Vue France pour y revenir.':'';}
function setup(m,menu,change){
 map=m;if(box)return;
 const row=el('label');row.style.cssText='display:flex;align-items:center;gap:8px;margin:9px 0;font-weight:650;cursor:pointer';box=el('input');box.type='checkbox';box.dataset.cimDepartmentPrices='';box.style.cssText='width:16px;height:16px;flex:none';row.append(box,el('span','Prix des départements (5 ans)'));
 note=el('div');note.style.cssText='color:#516579;font-size:11px;line-height:1.35';const sec=el('div');sec.style.cssText='border-top:1px solid #dce4ee;margin-top:8px;padding-top:8px';sec.append(row,note);menu.append(sec);
 box.addEventListener('change',()=>{if(!box.checked)hide();change();});
 const pane=map.createPane('cimDepartmentPrices');pane.style.zIndex=350;
 legend=el('aside');legend.id='cimDepartmentLegend';legend.setAttribute('aria-label','Prix médians des départements');legend.style.cssText='position:absolute;left:8px;bottom:15px;z-index:850;background:#fff;border:1px solid #bac9dc;border-radius:8px;padding:8px 9px;max-width:205px;box-shadow:0 2px 8px #0002;font:11px/1.35 system-ui;color:#172b48;pointer-events:none';legend.hidden=true;map.getContainer().append(legend);
}
function active(){return !!box?.checked&&map?.getZoom()<=7;}
async function load(){
 if(cached)return cached;
 if(!promise)promise=Promise.all([fetch('dvf-official/departements.json?v=20261231-1',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Prix HTTP '+r.status);return r.json();}),fetch('prix-departements/contours-1000m.geojson.gz?v=2026').then(async r=>{if(!r.ok)throw Error('Contours HTTP '+r.status);return window.CIMGzip.json(new Uint8Array(await r.arrayBuffer()));})]).then(([data,geo])=>{validate(data,geo);return cached={data,geo};}).catch(e=>{promise=null;throw e;});
 return promise;
}
function renderLegend(data,kind,r){
 legend.replaceChildren(el('strong','Prix au m² · France par département'),el('div',(kind==='Maison'?'Maisons':'Appartements')+' · '+date(data.period_start)+' au '+date(data.period_end)));
 const boundaries=r.cuts,labels=['Moins de '+nf.format(boundaries[0]),...boundaries.slice(1).map((v,i)=>nf.format(boundaries[i])+' à '+nf.format(v-1)),nf.format(boundaries.at(-1))+' et plus'];
 labels.forEach((v,i)=>{const row=el('div');row.style.cssText='display:flex;align-items:center;gap:6px;margin:3px 0';const sw=el('span');sw.style.cssText='width:11px;height:11px;border:1px solid #87949f;background:'+colors[i];row.append(sw,el('span',v+(i===0?' · moins cher':i===labels.length-1?' · plus cher':'')));legend.append(row);});
 const national=data.national[kind==='Maison'?1:0];legend.append(el('div','France : '+fmt(national[2])),el('small',r.n+' départements avec médiane qualifiée. Gris : données indisponibles. Prix agrégés sur cinq ans, pas prix actuel. Contours généralisés à 1 km.'));
}
function popup(f,data,kind){
 const code=f.properties.code,r=data.rows[code],metric=r?.[kind==='Maison'?2:1];const node=el('div');node.append(el('strong',(r?.[0]||f.properties.nom||'Territoire')+' · '+code),el('p',(kind==='Maison'?'Maisons':'Appartements')+' : '+fmt(metric?.[2])),el('p',metric?.[0]!=null?nf.format(metric[0])+' ventes retenues':'Données non diffusées dans ce référentiel'),el('small','Période '+date(data.period_start)+' au '+date(data.period_end)+' · médiane départementale, pas une estimation.'));
 const a=el('a','Source agrégée DVF');a.href=data.source;a.target='_blank';a.rel='noopener noreferrer';const contours=el('a',' · Contours administratifs (ODbL)');contours.href='https://www.data.gouv.fr/datasets/contours-administratifs';contours.target='_blank';contours.rel='noopener noreferrer';node.append(a,contours);return node;
}
async function render(kind){
 if(!active()){hide();return;}
 if(layer&&kindNow===kind&&map.hasLayer(layer)&&shown)return;
 const mine=++seq;legend.hidden=false;legend.replaceChildren(el('strong','Prix des départements'),el('p','Chargement des repères sur cinq ans…'));note.textContent='Repère départemental distinct de la carte locale.';
 try{
  const {data,geo}=await load();if(mine!==seq||!active())return;
  const r=ranges(data.rows,kind);if(r.cuts.length!==4)throw Error('Classes de prix insuffisantes');
  if(layer&&map.hasLayer(layer))map.removeLayer(layer);
  layer=L.geoJSON(geo,{pane:'cimDepartmentPrices',style:f=>({color:'#fff',weight:1,fillColor:colorFor(val(data.rows[f.properties.code],kind),r.cuts),fillOpacity:.65}),onEachFeature:(f,l)=>{l.bindTooltip(()=>{const row=data.rows[f.properties.code],m=row?.[kind==='Maison'?2:1],t=el('span',(row?.[0]||f.properties.nom)+' · '+fmt(m?.[2])+' · '+(m?.[0]!=null?nf.format(m[0])+' ventes':'non diffusé'));return t;});l.bindPopup(()=>popup(f,data,kind));}}).addTo(map);
  if(!shown){map.attributionControl?.addAttribution(attr);shown=true;}kindNow=kind;renderLegend(data,kind,r);
 }catch(e){if(mine!==seq||!active())return;legend.replaceChildren(el('strong','Prix des départements'),el('p','Données momentanément indisponibles. Désactivez puis réactivez la couche.'));note.textContent='Une réponse indisponible ne signifie pas un prix nul.';}
}
window.CIMDeptPrices={setup,active,render,hide};
})();
