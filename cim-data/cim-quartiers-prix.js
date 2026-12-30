(() => {
"use strict";
let pendingQuarter=null,openPending=null;
window.addEventListener('cim:quartier-requested',e=>{const d=e.detail;if(!d||!/^\d{5}$/.test(String(d.code))||typeof d.name!=='string'||!d.name.trim()||d.name.length>180)return;pendingQuarter={code:String(d.code),name:d.name};if(openPending)openPending();});
for(const type of ['cim:reset-selection','cim:territory-selected','cim:address-selected','cim:parcel-requested'])window.addEventListener(type,()=>{pendingQuarter=null;});
async function boot(){
 const map=window.CIMMap;if(!map||!window.L||window.CIMQuartierNational)return;
 const readGeo=async(file,n)=>{const res=await fetch(file+'?v=20261230-dvf-unifie1');if(!res.ok)throw Error('Quartiers : HTTP '+res.status);const data=await res.json();if(data.type!=='FeatureCollection'||data.features.length!==n)throw Error('Contours quartiers incomplets');return data;};
 const [base,paris,lyon]=await Promise.all([readGeo('quartiers-marches.json',152),readGeo('quartiers-paris-marches.json',80).catch(()=>null),readGeo('quartiers-lyon-marches.json',36).catch(()=>null)]);
 const data={type:'FeatureCollection',features:[...base.features,...(paris?.features||[]),...(lyon?.features||[])]};
 const palette=["#15966c","#65c044","#f0db35","#f39a35","#dc514d"], limits=[2000,3000,4000,5500];
 let kind="Appartement",period="2026_S1",enabled=true;
 const read=p=>p.marches?.[kind]?.[period]??{n:0,mediane:null};
 const color=v=>window.CIMPriceScale?.color(v)??(v==null?"#9ca3af":palette[limits.findIndex(n=>v<n)<0?4:limits.findIndex(n=>v<n)]);
 const pane=map.createPane("cimQuartierPrices");pane.style.zIndex=360;
 const style=f=>{const v=read(f.properties).mediane;return {color:v==null?"#7c8790":"#fff",weight:1,opacity:.85,fillColor:color(v),fillOpacity:v==null?.07:.38};};
 const text=(tag,s)=>{const n=document.createElement(tag);n.textContent=s;return n;};
 const money=v=>Math.round(v).toLocaleString("fr-FR")+" €/m²";
 function popup(f){const p=f.properties,r=read(p),d=document.createElement("div");d.append(text("strong",p.nom+" · "+p.commune));
 d.append(text("p",kind+" · "+(period==="2026_S1"?"janvier–juin 2026":"année 2025")));
 d.append(text("p",r.mediane==null?"Échantillon insuffisant ("+r.n+" ventes retenues)":money(r.mediane)+" · "+r.n+" ventes retenues"));
 d.append(text("small","Traitement CIM Data des DVF géolocalisées ; une signature locale, seuil 30, contours officiels. Repère territorial, pas estimation du bien."));
 if(p.licence){const meta=text('small','Contours : Ville de '+p.commune+' · '+p.licence);d.append(meta);const source=text('a','Source des contours');source.href=p.source;source.target='_blank';source.rel='noopener noreferrer';d.append(document.createElement('br'),source);}
 const old=p.historique_quartier_2021_2025;if(old&&old.cim_mediane_m2!=null){const more=document.createElement("details");more.append(text("summary","Repère historique 2021–2025"),text("p",money(old.cim_mediane_m2)+" · ancienne méthode, non directement comparable"));d.append(more);}
 return d;}
 const overlay=L.geoJSON(data,{pane:"cimQuartierPrices",attribution:'Quartiers : <a href="https://opendata.paris.fr/explore/dataset/quartier_paris/">Ville de Paris (ODbL)</a> · <a href="https://www.data.gouv.fr/datasets/conseils-de-quartier-de-la-commune-de-lyon">Ville de Lyon (Licence Ouverte)</a>',style,onEachFeature:(f,p)=>{p.bindPopup(()=>popup(f));}});
 window.CIMQuartiersLayer=overlay;window.CIMQuartiersCodes=new Set(data.features.map(f=>f.properties.code));
 const state=()=>({enabled,kind,period,covered:data.features.length,withPrice:data.features.filter(f=>read(f.properties).mediane!=null).length,zoom:map.getZoom()});
 function sync(){const shown=enabled&&map.getZoom()>=10;if(shown&&!map.hasLayer(overlay))overlay.addTo(map);if(!shown&&map.hasLayer(overlay))map.removeLayer(overlay);pane.classList.toggle("cim-price-fine",map.getZoom()>=16);window.CIMQuartiersCount=state().withPrice;window.dispatchEvent(new Event("cim:quartiers-ready"));}
 function select(k,p){if(!["Appartement","Maison"].includes(k)||!["2026_S1","2025"].includes(p))return;kind=k;period=p;map.closePopup();overlay.setStyle(style);sync();}
 window.CIMQuartierNational={state,recolor(){overlay.setStyle(style);},setEnabled(v){enabled=!!v;sync();},select};
 function openExact(){const req=pendingQuarter;if(!req)return;pendingQuarter=null;if(String(window.CIMSelectedTerritory?.code)!==req.code||window.CIMExternalAddress)return;const matches=[];overlay.eachLayer(layer=>{const p=layer.feature?.properties;if(p&&String(p.code)===req.code&&p.nom===req.name)matches.push(layer);});if(matches.length!==1){const box=document.querySelector('#cimTerritoryDossier');if(box)box.prepend(text('p','Quartier demandé indisponible : la vue de la commune est conservée.'));return;}const layer=matches[0];let bounds=layer.getBounds();if(!bounds?.isValid())return;enabled=true;select('Appartement','2026_S1');window.CIM328Volets?.show('right',false);map.fitBounds(bounds,{padding:[38,38],maxZoom:16,animate:false});sync();if(map.hasLayer(overlay))layer.openPopup(bounds.getCenter());}
 openPending=openExact;map.on('dragstart',()=>{pendingQuarter=null;});map.on("zoomend",sync);sync();openPending();
}
const go=()=>boot().catch(e=>{window.CIMQuartierNationalError=e.message;window.dispatchEvent(new Event("cim:quartiers-ready"));console.error(e);});
if(window.CIMMap)go();else window.addEventListener("cim:ready",go,{once:true});
})();
