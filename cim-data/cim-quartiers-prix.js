(() => {
"use strict";
async function boot(){
 const map=window.CIMMap;if(!map||!window.L||window.CIMQuartierNational)return;
 const res=await fetch("quartiers-marches.json");if(!res.ok)throw Error("Quartiers : HTTP "+res.status);
 const data=await res.json();if(data.type!=="FeatureCollection"||data.features.length!==152)throw Error("Contours quartiers incomplets");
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
 d.append(text("small","Médiane DVF monolocale, seuil 30, contours officiels. Repère territorial, pas estimation du bien."));
 const old=p.historique_quartier_2021_2025;if(old&&old.cim_mediane_m2!=null){const more=document.createElement("details");more.append(text("summary","Repère historique 2021–2025"),text("p",money(old.cim_mediane_m2)+" · ancienne méthode, non directement comparable"));d.append(more);}
 return d;}
 const overlay=L.geoJSON(data,{pane:"cimQuartierPrices",style,onEachFeature:(f,p)=>{p.bindPopup(()=>popup(f));}});
 window.CIMQuartiersLayer=overlay;window.CIMQuartiersCodes=new Set(data.features.map(f=>f.properties.code));
 const state=()=>({enabled,kind,period,covered:data.features.length,withPrice:data.features.filter(f=>read(f.properties).mediane!=null).length,zoom:map.getZoom()});
 function sync(){const shown=enabled&&map.getZoom()>=13;if(shown&&!map.hasLayer(overlay))overlay.addTo(map);if(!shown&&map.hasLayer(overlay))map.removeLayer(overlay);pane.classList.toggle("cim-price-fine",map.getZoom()>=16);window.CIMQuartiersCount=state().withPrice;window.dispatchEvent(new Event("cim:quartiers-ready"));}
 function select(k,p){if(!["Appartement","Maison"].includes(k)||!["2026_S1","2025"].includes(p))return;kind=k;period=p;map.closePopup();overlay.setStyle(style);sync();}
 window.CIMQuartierNational={state,recolor(){overlay.setStyle(style);},setEnabled(v){enabled=!!v;sync();},select};
 map.on("zoomend",sync);sync();
}
const go=()=>boot().catch(e=>{window.CIMQuartierNationalError=e.message;window.dispatchEvent(new Event("cim:quartiers-ready"));console.error(e);});
if(window.CIMMap)go();else window.addEventListener("cim:ready",go,{once:true});
})();