(()=>{
'use strict';
const ROOT='vent/stations.json.gz?v=20270101-2026',SECTORS=['N','NE','E','SE','S','SO','O','NO'],nf=n=>new Intl.NumberFormat('fr-FR',{maximumFractionDigits:1}).format(n);
function pointOf(a,p){const o=p||a;if(!o||[o.longitude,o.latitude].some(v=>v==null||typeof v==='boolean'||typeof v==='string'&&!v.trim()))return null;const t=[Number(o.longitude),Number(o.latitude)];return t.every(Number.isFinite)&&t[0]>=-6&&t[0]<=10&&t[1]>=41&&t[1]<=52?t:null;}
function depOf(code){let c=String(code||'');if(/^2[AB]\d{3}$/.test(c))return '20';return /^(0[1-9]|[1-8]\d|9[0-5])\d{3}$/.test(c)?c.slice(0,2):null;}
function distance(a,b){const r=Math.PI/180,lat1=a[1]*r,lat2=b[1]*r,dl=(b[0]-a[0])*r,dp=lat2-lat1;const h=Math.sin(dp/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dl/2)**2;return 6371*2*Math.asin(Math.sqrt(Math.min(1,h)));}
function validate(j){
 if(j?.schema!=='cim-vent-stations-1'||j.period?.from!=='2026-01-01'||j.period?.to!=='2026-12-30'||Object.keys(j.sources||{}).length!==95||Object.keys(j.stations||{}).length!==734)throw Error('Édition vent non vérifiée');
 for(const [id,s] of Object.entries(j.stations)){
  if(!/^\d{8}$/.test(id)||typeof s.name!=='string'||!s.name.trim()||!pointOf({longitude:s.lon,latitude:s.lat})||!Number.isFinite(s.alt)||!Number.isFinite(s.max_kmh)||s.max_kmh<0||s.max_kmh>=300||s.days_expected!==364||!Number.isInteger(s.days_valid)||s.days_valid<1||s.days_valid>364||s.eligible_comparison!==(s.days_valid/364>=.9)||!Number.isInteger(s.gust_days_ge60)||!Number.isInteger(s.gust_days_ge90)||s.gust_days_ge90<0||s.gust_days_ge60<s.gust_days_ge90||s.days_valid<s.gust_days_ge60||!Array.isArray(s.direction_strong_8sectors)||s.direction_strong_8sectors.length!==8||s.direction_strong_8sectors.some(v=>!Number.isInteger(v)||v<0)||!Number.isInteger(s.direction_strong_unknown)||s.direction_strong_unknown<0||s.direction_strong_8sectors.reduce((a,b)=>a+b,0)+s.direction_strong_unknown!==s.gust_days_ge60||!Object.prototype.hasOwnProperty.call(j.sources,s.source_department))throw Error('Station vent invalide '+id);
 }return j;
}
function select(j,{code,address,parcel}){
 const p=pointOf(address,parcel),dep=depOf(code);if(!dep)return [];
 const rows=Object.entries(j.stations).map(([id,s])=>({...s,id,km:p?distance(p,[s.lon,s.lat]):null}));
 if(p)return rows.sort((a,b)=>a.km-b.km||a.id.localeCompare(b.id)).slice(0,3);
 return rows.filter(s=>s.source_department===dep).sort((a,b)=>a.name.localeCompare(b.name,'fr')||a.id.localeCompare(b.id));
}
if(typeof module!=='undefined'&&module.exports){module.exports={pointOf,depOf,distance,validate,select};return;}
let pending=null;
async function data(){if(!pending)pending=fetch(ROOT).then(async r=>{if(!r.ok)throw Error('Source indisponible');return validate(await window.CIMGzip.json(new Uint8Array(await r.arrayBuffer())));}).catch(e=>{pending=null;throw e;});return pending;}
function el(tag,txt){const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;return e;}
function link(box){const e=el('a','Consulter les données officielles Météo-France');e.href='https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-quotidiennes';e.target='_blank';e.rel='noopener noreferrer';e.style.cssText='display:block;color:#1263ad;margin-top:8px';box.append(e);}
function card(s){
 const a=el('section');a.style.cssText='padding:8px;border:1px solid #d5e0eb;border-radius:8px;background:#f8fbff;margin:8px 0';a.append(el('strong',s.name));
 a.append(el('p',(s.km===null?'Station de référence':(s.km<.1?'À moins de 100 m':nf(s.km)+' km à vol d’oiseau'))+' · altitude '+nf(s.alt)+' m'));
 const summary=el('p',nf(s.gust_days_ge60)+' jours avec rafales ≥ 60 km/h · '+nf(s.gust_days_ge90)+' jours ≥ 90 km/h');summary.style.cssText='font-size:14px;font-weight:650;margin:5px 0';a.append(summary,el('p','Rafale maximale enregistrée : '+nf(s.max_kmh)+' km/h'),el('small',s.days_valid+' jours observés sur '+s.days_expected+(s.eligible_comparison?'':' · couverture insuffisante pour comparer ces totaux')));
 const known=s.direction_strong_8sectors.reduce((a,b)=>a+b,0);
 if(known){const max=Math.max(...s.direction_strong_8sectors),dirs=SECTORS.filter((_,i)=>s.direction_strong_8sectors[i]===max).join(' / ');const d=el('details');d.append(el('summary','Direction des rafales fortes'),el('p','Direction la plus fréquente lors des jours ≥60 km/h : '+dirs+'. '+known+' jours avec direction renseignée, '+s.direction_strong_unknown+' sans direction.'));const grid=el('div');grid.style.cssText='display:grid;grid-template-columns:repeat(4,1fr);gap:4px';for(let i=0;i<8;i++){const t=el('div',SECTORS[i]+' '+s.direction_strong_8sectors[i]);t.style.cssText='background:#e8f1f8;padding:5px;border-radius:4px;text-align:center;font-size:12px';grid.append(t);}d.append(grid,el('small',s.direction_assimilated_strong+' directions assimilées par la source. Il ne s’agit pas du vent moyen.'));a.append(d);}
 return a;
}
function mount(parent,context,isCurrent=()=>true){
 if(!depOf(context.code))return;
 const d=el('details');d.dataset.cimVentStations='';d.style.cssText='margin:8px 0;padding:9px;border:1px solid #d5e0eb;border-radius:8px;background:#fff;color:#183a59';const s=el('summary','Vent et rafales observés');s.style.cssText='cursor:pointer;min-height:32px;font-weight:650';const box=el('div');d.append(s,box);parent.append(d);
 d.addEventListener('toggle',async()=>{if(!d.open||['loading','ready'].includes(d.dataset.state))return;d.dataset.state='loading';box.replaceChildren(el('p','Recherche des stations Météo-France…'));try{
 const j=await data();if(!d.isConnected||!isCurrent())return;const rows=select(j,context),p=pointOf(context.address,context.parcel);
 box.replaceChildren(el('p','Du 1er janvier au 30 décembre 2026. '+(p?'Stations les plus proches du point sélectionné.':(depOf(context.code)==='20'?'Stations de Corse, pas de mesure à la commune.':'Stations du département, pas de mesure à la commune.'))));
 if(!rows.length)box.append(el('p','Aucune station avec rafales validées dans ce département. Recherchez une adresse pour voir les stations proches.'));
 else if(p){for(const x of rows)box.append(card(x));}
 else{const lab=el('label','Choisissez une station : '),sel=el('select');sel.style.cssText='display:block;width:100%;min-height:44px;margin:6px 0';for(const x of rows){const o=el('option',x.name);o.value=x.id;sel.append(o);}const holder=el('div');function render(){const row=rows.find(x=>x.id===sel.value);if(row)holder.replaceChildren(card(row));}sel.addEventListener('change',render);lab.append(sel);box.append(lab,holder);render();}
 const caveat=el('small','Mesures aux stations (rafale moyenne sur 3 secondes à 10 m), pas à votre adresse ou dans votre jardin. Les reliefs, bâtiments et conditions locales modifient le vent. Seuils indicatifs, pas une prévision, une normale climatique ni un bulletin de vigilance.');caveat.style.cssText='display:block;color:#52677b;margin-top:8px';box.append(caveat);link(box);d.dataset.state='ready';
 }catch(e){if(d.isConnected&&isCurrent()){box.replaceChildren(el('p','Données de stations temporairement indisponibles. Fermez puis rouvrez pour réessayer.'));link(box);d.dataset.state='error';}}});
}
window.CIMVentStations={mount};
})();
