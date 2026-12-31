(()=>{
'use strict';
const ROOTS={lo:'transit-lo/',odbl:'transit-odbl/'};
const SCHEMA='cim-transit-pilot-1',NET='cim-transit-pilot-network-1',VERSION='20261231-transit1';
const modes=[[1,'Bus'],[2,'Tramway'],[4,'Métro'],[8,'Train'],[16,'Navette maritime'],[32,'Téléphérique'],[64,'Funiculaire'],[128,'Trolleybus'],[256,'Monorail'],[512,'Autre transport'],[1024,'Car']];
const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const rad=n=>n*Math.PI/180;
function distance(a,b){const p=rad(a[0]),q=rad(b[0]),d=q-p,e=rad(b[1]-a[1]);return 6371008.8*2*Math.asin(Math.min(1,Math.sqrt(Math.sin(d/2)**2+Math.cos(p)*Math.cos(q)*Math.sin(e/2)**2)));}
function candidateKeys(index,point,radius){
 if(!Array.isArray(point)||point.length!==2||!point.every(Number.isFinite)||Math.abs(point[0])>85||Math.abs(point[1])>180||!Number.isFinite(radius)||radius<=0||radius>3000)throw Error('Périmètre invalide');
 const [lat,lon]=point,dy=radius/111100,dx=dy/Math.max(.01,Math.cos(rad(lat)));
 return Object.entries(index.sources).filter(([,s])=>{const [w,south,e,n]=s.bbox_microdegrees.map(x=>x/1e6);return !(lon+dx<w||lon-dx>e||lat+dy<south||lat-dy>n);}).map(([k])=>k);
}
const keyOK=k=>/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(k);
const dateOK=d=>typeof d==='string'&&/^20\d\d-\d\d-\d\d$/.test(d);
const allowedSource=s=>{try{const u=new URL(s);return u.protocol==='https:'&&['www.data.gouv.fr','prim.iledefrance-mobilites.fr','transport.data.gouv.fr'].includes(u.hostname)&&!u.username&&!u.password;}catch{return false;}};
function validIndex(index,lic){
 if(index?.schema!==SCHEMA||!index.sources||Array.isArray(index.sources)||!Object.keys(index.sources).length)return false;
 return Object.entries(index.sources).every(([k,s])=>keyOK(k)&&typeof s.name==='string'&&s.name&&Number.isInteger(s.rows)&&s.rows>0&&s.rows<100000&&Number.isInteger(s.bytes)&&s.bytes>0&&s.bytes<2000000&&/^[a-f0-9]{64}$/.test(s.sha256)&&Array.isArray(s.bbox_microdegrees)&&s.bbox_microdegrees.length===4&&s.bbox_microdegrees.every(Number.isInteger)&&s.bbox_microdegrees[0]<=s.bbox_microdegrees[2]&&s.bbox_microdegrees[1]<=s.bbox_microdegrees[3]&&allowedSource(s.source)&&typeof s.date==='string'&&dateOK(s.date.slice(0,10))&&((s.basis==='geographic_reference'&&s.valid_from==null&&s.valid_to==null)||(s.basis==='planning_14_days'&&dateOK(s.valid_from)&&dateOK(s.valid_to)&&s.valid_from<=s.valid_to))&&(lic==='lo'?['lov2','fr-lo'].includes(s.licence):s.licence==='odc-odbl'&&typeof s.attribution==='string'&&s.attribution.includes('ODbL')&&s.licence_url==='https://opendatacommons.org/licenses/odbl/1-0/'));
}
function validateNetwork(meta,g,key){if(!g||g.schema!==NET||g.source!==key||!Array.isArray(g.rows)||g.rows.length!==meta.rows)throw Error('Référentiel non conforme');const ids=new Set(),[w,s,e,n]=meta.bbox_microdegrees;
 for(const r of g.rows){if(!Array.isArray(r)||r.length!==6||typeof r[0]!=='string'||!r[0]||ids.has(r[0])||typeof r[1]!=='string'||!r[1].trim()||!Number.isInteger(r[2])||r[2]<s||r[2]>n||Math.abs(r[2])>85000000||!Number.isInteger(r[3])||r[3]<w||r[3]>e||Math.abs(r[3])>180000000||!Number.isInteger(r[4])||r[4]<0||r[4]>2047||!Array.isArray(r[5])||!r[5].every(x=>typeof x==='string'&&x.length<300))throw Error('Point de transport non conforme');ids.add(r[0]);}return g;
}
function rank(index,networks,point,radius,day){
 const considered=candidateKeys(index,point,radius),rows=[],missing=[];
 for(const key of considered){const meta=index.sources[key],g=networks[key];if(!g){missing.push(key);continue;}validateNetwork(meta,g,key);
  const planned=meta.basis==='planning_14_days',fresh=planned&&day>=meta.valid_from&&day<=meta.valid_to;
  for(const [id,name,ilat,ilon,mask,lines] of g.rows){
   const p=[ilat/1e6,ilon/1e6],metres=distance(point,p);
   if(metres<=radius)rows.push({key,id,name,p,metres,mask,lines:fresh||!planned?lines:[],basis:planned?(fresh?'planning_14_days':'planning_expired'):'geographic_reference'});
  }
 }
 rows.sort((a,b)=>a.metres-b.metres||a.key.localeCompare(b.key)||a.id.localeCompare(b.id));
 const grouped=[];
 for(const a of rows){const old=grouped.find(b=>b.key===a.key&&b.mask===a.mask&&norm(b.name)===norm(a.name)&&distance(a.p,b.p)<=80);if(old){old.members++;old.lines=[...new Set([...old.lines,...a.lines])].sort();}else grouped.push({...a,members:1});}
 return {considered,missing,rows:grouped};
}
function labelModes(mask){return modes.filter(([bit])=>mask&bit).map(([,s])=>s).join(' / ')||'Arrêt du réseau';}
function compactRows(rows,limit=5){
 // Prefer a nearest representative of each known mode before filling with distance order.
 const selected=[],set=new Set();
 const pick=r=>{if(r&&!set.has(r)){selected.push(r);set.add(r);}};
 pick(rows[0]);const present=rows.reduce((m,x)=>m|x.mask,0);
 for(const [bit] of modes){if(selected.length>=limit)break;if(present&bit&&!selected.some(x=>x.mask&bit))pick(rows.find(x=>x.mask&bit));}
 for(const r of rows){if(selected.length>=limit)break;pick(r);}
 return selected.sort((a,b)=>a.metres-b.metres||a.name.localeCompare(b.name));
}
if(typeof module!=='undefined'&&module.exports){module.exports={distance,candidateKeys,validIndex,validateNetwork,rank,labelModes,compactRows};return;}
const indexes=new Map(),parts=new Map();
async function request(path,key){const r=await fetch(path+'?v='+encodeURIComponent(key),path.endsWith('index.json')?{cache:'no-cache'}:{});if(!r.ok)throw Error('Référentiel HTTP '+r.status);return path.endsWith('.gz')?window.CIMGzip.json(new Uint8Array(await r.arrayBuffer())):r.json();}
async function getIndex(lic){if(!indexes.has(lic))indexes.set(lic,request(ROOTS[lic]+'index.json',VERSION).then(x=>{if(!validIndex(x,lic))throw Error('Index transports invalide');return x;}).catch(e=>{indexes.delete(lic);throw e;}));return indexes.get(lic);}
async function getPart(lic,key,meta){const k=lic+'/'+key;let p=parts.get(k);if(p)parts.delete(k);else p=request(ROOTS[lic]+key+'.json.gz',meta.sha256.slice(0,20)).then(x=>validateNetwork(meta,x,key)).catch(e=>{parts.delete(k);throw e;});parts.set(k,p);while(parts.size>8)parts.delete(parts.keys().next().value);return p;}
function today(){try{const a=new Intl.DateTimeFormat('fr-FR',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Europe/Paris'}).formatToParts(new Date());const d=Object.fromEntries(a.map(x=>[x.type,x.value]));return d.year+'-'+d.month+'-'+d.day;}catch{return new Date().toISOString().slice(0,10);}}
const frdate=s=>s.slice(0,10).split('-').reverse().join('/');
const el=(tag,txt)=>{const a=document.createElement(tag);if(txt!==undefined)a.textContent=txt;return a;};
const distanceLabel=m=>m<10?'moins de 10 m':m<1000?'environ '+Math.round(m/10)*10+' m':'environ '+(Math.round(m/100)/10).toLocaleString('fr-FR')+' km';
function link(parent,label,url){const a=el('a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.style.cssText='display:block;color:#1263ad;margin:6px 0;font-size:12px;overflow-wrap:anywhere';parent.append(a);}
function mount(parent,lonlat,parcel,current){
 if(!Array.isArray(lonlat)||lonlat.length!==2||!lonlat.every(Number.isFinite))return;
 const point=[lonlat[1],lonlat[0]],d=el('details');d.dataset.cimTransitLocal='';d.style.cssText='border-top:1px solid #d5e0eb;margin:10px 0;padding-top:8px;color:#294968';const s=el('summary','Arrêts de bus, métro et tram');s.style.cssText='font-size:13px;font-weight:700;cursor:pointer;padding:7px 0;min-height:32px';const result=el('div');result.setAttribute('aria-live','polite');const l=el('label','Rayon : '),select=el('select');select.setAttribute('aria-label','Rayon des arrêts');select.style.cssText='min-height:40px;padding:6px;border:1px solid #94adc5;background:white;color:#193e60;border-radius:6px;font-size:14px';for(const [v,t] of [[500,'500 m'],[1000,'1 km'],[3000,'3 km']]){const op=el('option',t);op.value=String(v);select.append(op);}select.value='1000';l.append(select);d.append(s,l,result);parent.append(d);let seq=0,loaded=null;
 function card(r,meta){const p=el('div');p.dataset.transitStop=r.id;p.dataset.transitNetwork=r.key;p.dataset.metres=String(Math.round(r.metres));p.style.cssText='padding:7px 0;border-bottom:1px solid #dbe5ed;font-size:13px;overflow-wrap:anywhere';p.append(el('strong',r.name),el('br'),document.createTextNode(labelModes(r.mask)+' · '+distanceLabel(r.metres)),el('br'),el('small',meta.name+(r.lic==='odbl'?' · © '+meta.publisher+' (ODbL)':'')));
  if(r.lines.length){const line=el('p','Lignes référencées : '+r.lines.slice(0,6).join(', ')+(r.lines.length>6?' + '+(r.lines.length-6)+' autres':''));line.style.cssText='margin:3px 0;font-size:12px';p.append(line);}
  if(r.basis==='planning_expired')p.append(el('p','Fenêtre de service périmée ; arrêt historique à vérifier.'));return p;}
 async function reconcile(lic,radius,day){const index=await getIndex(lic),keys=candidateKeys(index,point,radius),networks={};await Promise.all(keys.map(async k=>{try{networks[k]=await getPart(lic,k,index.sources[k]);}catch{}}));return {lic,index,...rank(index,networks,point,radius,day)};}
 async function render(){const mine=++seq,radius=Number(select.value),day=today();loaded=null;d.dataset.state='loading';result.replaceChildren(el('p','Recherche dans les référentiels de transport…'));
  const all=await Promise.all(['lo','odbl'].map(lic=>reconcile(lic,radius,day).catch(()=>({lic,error:true,rows:[],considered:[],missing:[]}))));
  if(mine!==seq||!current()||!d.isConnected||!d.open)return;result.replaceChildren();
  const fail=all.some(x=>x.error||x.missing.length),rows=all.flatMap(x=>x.rows.map(r=>({...r,lic:x.lic,meta:x.index.sources[r.key]}))).sort((a,b)=>a.metres-b.metres||a.name.localeCompare(b.name));const selected=compactRows(rows),seen=new Set(selected);
  if(fail){const warn=el('p','Certains référentiels sont momentanément indisponibles. Résultats partiels ; fermez puis rouvrez pour réessayer.');warn.style.cssText='font-weight:700;color:#80500d';result.append(warn);}
  if(!rows.length)result.append(el('p',fail?'Aucun résultat dans les seules sources consultables.':all.some(x=>x.considered.length)?'Aucun arrêt repéré dans ce rayon par les sources intégrées.':'Ce secteur n’est pas encore documenté par nos réseaux intégrés. Cela ne signifie pas qu’il n’existe aucun transport.'));
  selected.forEach(r=>result.append(card(r,r.meta)));if(rows.length>selected.length){const more=el('details');more.append(el('summary','Autres arrêts les plus proches'));rows.filter(r=>!seen.has(r)).slice(0,15).forEach(r=>more.append(card(r,r.meta)));result.append(more);}
  const note=el('p',(parcel?'Distance depuis le point de référence de la parcelle. ':'Distance depuis les coordonnées de l’adresse. ')+'Distance à vol d’oiseau vers les points publiés, pas un temps de marche. Les quais proches peuvent être regroupés ; directions et horaires du jour à vérifier. Les réseaux ne sont pas exhaustifs.');note.style.cssText='font-size:12px;line-height:1.45';result.append(note);
  const src=el('details');src.append(el('summary','Sources, dates et limites'));for(const x of all)if(x.index)for(const k of x.considered){const m=x.index.sources[k],p=el('p');p.style.cssText='font-size:12px;margin:6px 0';p.append(el('strong',m.name),el('br'),document.createTextNode(x.missing.includes(k)?'Source momentanément indisponible.':m.basis==='geographic_reference'?'Référentiel géographique, pas de garantie de desserte.':'Arrêts ayant au moins un service prévu du '+frdate(m.valid_from)+' au '+frdate(m.valid_to)+' ; pas nécessairement chaque jour.'),el('br'),document.createTextNode('Édition source : '+frdate(m.date)));src.append(p);link(src,'Source officielle',m.source);if(x.lic==='odbl'){src.append(el('small',m.attribution));link(src,'Licence ODbL 1.0',m.licence_url);link(src,'Télécharger la base dérivée indépendante',ROOTS.odbl+k+'.json.gz');}else src.append(el('small','Données ouvertes · '+(m.publisher||m.name)));}src.append(el('p','Aucun horaire ni trajet en temps réel ; vérifier sur le site du réseau.'));result.append(src);
  d.dataset.state=fail?'partial':rows.length?'ready':'unavailable';if(!fail)loaded=radius;
 }
 d.addEventListener('toggle',()=>{if(d.open&&loaded!==Number(select.value))render();else if(!d.open)seq++;});select.addEventListener('change',()=>{if(d.open)render();});
}
window.CIMTransitLocal={mount};
})();
