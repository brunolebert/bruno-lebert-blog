(() => {
"use strict";
function init(){const menu=document.getElementById("cimLayersMenu"),map=window.CIMMap;
 if(!menu||!map||document.getElementById("cimLayersSidebar"))return false;
 const panel=document.createElement("details");panel.id="cimLayersSidebar";panel.className="cim-quartier-menu";panel.style.cssText="border-top:1px solid #dce4ee;border-bottom:1px solid #dce4ee;padding:8px 0;margin:6px 0;font:12px system-ui;line-height:1.55";
 const summary=document.createElement("summary");summary.textContent="Prix par quartier";panel.append(summary);
 const toggle=document.createElement("label"),checkbox=document.createElement("input");checkbox.type="checkbox";checkbox.checked=true;checkbox.setAttribute("aria-label","Afficher les prix par quartier");toggle.append(checkbox,document.createTextNode(" Quartiers colorés"));panel.append(toggle);
 const legend=document.createElement("div");legend.className="cim-sidebar-gradient";panel.append(legend);
 const small=document.createElement("small");small.textContent="Vert = moins cher, rouge = plus cher, gris = échantillon insuffisant. La légende s’adapte à la ville.";panel.append(small);
 function choice(title,values){const l=document.createElement("label");l.textContent=title+" ";const s=document.createElement("select");s.setAttribute("aria-label",title);for(const [v,t] of values){const o=document.createElement("option");o.value=v;o.textContent=t;s.append(o);}l.append(s);panel.append(l);return s;}
 const kind=choice("Type de bien",[["Appartement","Appartement"],["Maison","Maison"]]);
 const period=choice("Période",[["2026_S1","Janv.–juin 2026"],["2025","Année 2025"]]);
 const status=document.createElement("small");status.id="cimLayersStatus";status.setAttribute("role","status");panel.append(status);
 menu.insertBefore(panel,menu.children[1]||null);
 function sync(){const api=window.CIMQuartierNational;
  if(!api){status.textContent=window.CIMQuartierNationalError?"Données quartiers indisponibles":"Chargement des quartiers…";return;}
  const s=api.state();checkbox.checked=s.enabled;kind.value=s.kind;period.value=s.period;
  status.textContent=s.withPrice+"/"+s.covered+" quartiers documentés · Marseille, Nantes, Bordeaux · "+(s.enabled?(s.zoom>=13?"visibles":"zoomez pour voir"):"masqués");
 }
 checkbox.onchange=()=>window.CIMQuartierNational?.setEnabled(checkbox.checked);
 kind.onchange=period.onchange=()=>window.CIMQuartierNational?.select(kind.value,period.value);
 window.addEventListener("cim:quartiers-ready",sync);sync();
 function hideObsoleteControls(){document.querySelectorAll(".leaflet-control").forEach(el=>{const t=(el.textContent||"").trim();if(t.includes("Boulevard Chave")&&t.includes("données historiques DVF"))el.style.display="none";});}
 hideObsoleteControls();window.addEventListener("cim:ready",hideObsoleteControls);
}
const observer=new MutationObserver(()=>{if(document.getElementById("cimLayersMenu")&&window.CIMMap){observer.disconnect();init();}});observer.observe(document.documentElement,{childList:true,subtree:true});if(document.getElementById("cimLayersMenu")&&window.CIMMap){observer.disconnect();init();}window.addEventListener("cim:ready",()=>{if(document.getElementById("cimLayersMenu")){observer.disconnect();init();}},{once:true});
})();