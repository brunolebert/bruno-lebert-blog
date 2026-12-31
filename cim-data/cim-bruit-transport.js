(()=>{
'use strict';
const ROOT='bruit-transport/',VERSION='20261231-cerema2022-v2',SOURCE='https://www.data.gouv.fr/datasets/cartes-de-bruit-strategiques-des-reseaux-routiers-et-ferroviaires-non-concedes-directive-europeenne-2002-49-ce/';
const N=500,STEP=.0002,ALLOWED=[[55,60,65,70,75],[50,55,60,65,70],[55,60,65,70,75],[50,55,60,65,70]];
const validDept=code=>/^(13|84)\d{3}$/.test(String(code??''));
function locate(point){
 const [lon,lat]=point||[];if(!Number.isFinite(lon)||!Number.isFinite(lat)||Math.abs(lon)>180||Math.abs(lat)>90)throw Error('Point invalide');
 const x=Math.floor(lon*10),y=Math.floor(lat*10),col=Math.max(0,Math.min(N-1,Math.floor((lon-x/10)/STEP))),row=Math.max(0,Math.min(N-1,Math.floor(((y+1)/10-lat)/STEP)));
 return{x,y,offset:row*N+col};
}
function ranges(encoded,channel,emit){
 if(typeof encoded!=='string'||encoded.length>4_000_000||!ALLOWED[channel])throw Error('Tuile bruit invalide');
 const s=typeof atob==='function'?atob(encoded):Buffer.from(encoded,'base64').toString('binary');let i=0,last=0;
 function get(){let out=0,shift=0;for(;;){if(i>=s.length||shift>21)throw Error('Flux bruit incomplet');let b=s.charCodeAt(i++);out+=(b&127)*2**shift;if(!(b&128))return out;shift+=7;}}
 while(i<s.length){const start=last+get(),len=get(),val=s.charCodeAt(i++);if(!len||start+len>N*N||!ALLOWED[channel].includes(val))throw Error('Classe bruit invalide');emit(start,len,val);last=start+len;}
}
function valueAt(tile,offset){
 if(!Array.isArray(tile)||tile.length!==4||!Number.isInteger(offset)||offset<0||offset>=N*N)throw Error('Tuile bruit invalide');
 return tile.map((s,i)=>{let v=0;ranges(s,i,(start,n,val)=>{if(offset>=start&&offset<start+n)v=val;});return v;});
}
function viewportTiles(index,bounds){
 const [west,south,east,north]=bounds;const tiles=[];
 for(const [row,m] of Object.entries(index.rows)){const y=Number(row);if(y/10>north||(y+1)/10<south)continue;
 for(const x of m.tiles)if(x/10<=east&&(x+1)/10>=west)tiles.push({x,y});}
 return tiles;
}
function validateIndex(index){
 if(index?.schema!==2||index.step!==STEP||index.tileSize!==N||JSON.stringify(index.channels)!=='["R_LD","R_LN","F_LD","F_LN"]'||JSON.stringify(index.departements)!=='["13","84"]'||index.year!==2022||!index.rows||typeof index.rows!=='object')throw Error('Index bruit invalide');
 let n=0;for(const [y,m] of Object.entries(index.rows)){if(!/^\d{3}$/.test(y)||m.path!==y+'.json.gz'||!Array.isArray(m.tiles)||m.tiles.some(x=>!Number.isInteger(x))||new Set(m.tiles).size!==m.tiles.length)throw Error('Index bruit invalide');n+=m.tiles.length;}if(n!==index.tileCount)throw Error('Index bruit incomplet');return index;
}
if(typeof module!=='undefined'&&module.exports){module.exports={validDept,locate,ranges,valueAt,viewportTiles,validateIndex};return;}
let indexPromise=null;const cache=new Map();
async function index(){if(!indexPromise)indexPromise=fetch(ROOT+'index.json?v='+VERSION).then(r=>{if(!r.ok)throw Error('Index bruit indisponible');return r.json();}).then(validateIndex).catch(e=>{indexPromise=null;throw e;});return indexPromise;}
function group(y,m){const key=String(y);if(!cache.has(key)){cache.set(key,fetch(ROOT+m.path+'?v='+VERSION).then(async r=>{if(!r.ok)throw Error('Source bruit indisponible');const data=await window.CIMGzip.json(new Uint8Array(await r.arrayBuffer()));if(!data||Object.keys(data).length!==m.tiles.length||m.tiles.some(x=>!Array.isArray(data[String(x)])||data[String(x)].length!==4))throw Error('Source bruit incomplète');return data;}).catch(e=>{cache.delete(key);throw e;}));while(cache.size>6)cache.delete(cache.keys().next().value);}return cache.get(key);}
async function sample(point){const p=locate(point),ind=await index(),m=ind.rows[String(p.y)];if(!m?.tiles.includes(p.x))return [0,0,0,0];return valueAt((await group(p.y,m))[String(p.x)],p.offset);}
const el=(tag,text)=>{const a=document.createElement(tag);if(text)a.textContent=text;return a;};
const explain='Modélisation officielle Cerema 2022 des grandes infrastructures routières et ferroviaires non concédées. Maille d’environ 20 m, au point de référence, pas une mesure actuelle ni le bruit dans le logement. Hors contour ne signifie pas absence de bruit ; autres routes, activités et sources non couvertes.';
function sourceLink(p){const a=el('a','Source Cerema · cartes stratégiques 2022');a.href=SOURCE;a.target='_blank';a.rel='noopener noreferrer';a.style.cssText='display:block;margin:6px 0;color:#1263ad';p.append(a);}
function mount(parent,{code,point}){
 const d=el('details');d.dataset.cimBruitTransport='';d.style.cssText='margin-top:8px;padding:8px;background:#fff;border:1px solid #d5e0eb;border-radius:8px;color:#183a59';
 const s=el('summary','Bruit routier et ferroviaire');s.style.cssText='cursor:pointer;min-height:32px;font-weight:650';const box=el('div');d.append(s,box);parent.append(d);
 d.addEventListener('toggle',async()=>{if(!d.open||d.dataset.state==='ready'||d.dataset.state==='loading')return;box.replaceChildren();if(!validDept(code)){box.append(el('p','Couche actuellement intégrée pour les Bouches-du-Rhône et le Vaucluse. Ce territoire n’est pas encore couvert.'));sourceLink(box);d.dataset.state='uncovered';return;}
  d.dataset.state='loading';box.append(el('p','Consultation de la carte de bruit…'));try{const vals=await sample(point);if(!d.isConnected)return;box.replaceChildren();const names=['Route · jour/soir/nuit (Lden)','Route · nuit (Lnight)','Rail · jour/soir/nuit (Lden)','Rail · nuit (Lnight)'];for(let i=0;i<4;i++){const p=el('p');p.style.cssText='margin:5px 0;font-size:13px';const v=vals[i],top=i%2?70:75;p.append(el('strong',names[i]+' : '),document.createTextNode(v?(v===top?'≥ '+v+' dB(A)':v+' à moins de '+(v+5)+' dB(A)'):'Hors contour cartographié'));box.append(p);}box.append(el('small',explain));sourceLink(box);d.dataset.state='ready';}catch{if(d.isConnected){box.replaceChildren(el('p','Source temporairement indisponible. Aucun niveau n’est déduit. Refermez puis rouvrez pour réessayer.'));sourceLink(box);d.dataset.state='error';}}});
}
let overlay=null,epoch=0,active=false;
const palette={50:[245,211,97],55:[249,181,70],60:[235,125,43],65:[218,72,48],70:[153,40,90],75:[100,24,106]};
function image(tile,mode){const c=document.createElement('canvas');c.width=N;c.height=N;const ctx=c.getContext('2d');const image=ctx.createImageData(N,N);const val=new Uint8Array(N*N);for(const n of (mode==='night'?[1,3]:[0,2]))ranges(tile[n],n,(st,len,v)=>{for(let i=st;i<st+len;i++)if(v>val[i])val[i]=v;});for(let i=0;i<val.length;i++){if(val[i]){const color=palette[val[i]];const k=i*4;image.data[k]=color[0];image.data[k+1]=color[1];image.data[k+2]=color[2];image.data[k+3]=170;}}ctx.putImageData(image,0,0);return c.toDataURL('image/png');}
function init(){
 const map=window.CIMMap,menu=document.getElementById('cimLayersMenu');if(!map||!menu||document.getElementById('cimBruitLayer'))return;
 const root=el('div');root.id='cimBruitLayer';root.style.cssText='margin:8px 0;padding-top:8px;border-top:1px solid #d5e0eb;font:13px system-ui';
 const label=el('label');label.style.cssText='display:flex;align-items:center;gap:8px;min-height:36px';const input=el('input');input.type='checkbox';input.setAttribute('aria-label','Afficher le bruit des transports');label.append(input,el('span','Bruit des transports (Cerema)'));
 const mode=el('select');mode.setAttribute('aria-label','Période de bruit');mode.style.cssText='display:block;width:100%;min-height:36px;margin:6px 0';for(const [v,t] of [['day','Jour / soir / nuit (Lden)'],['night','Nuit (Lnight)']]){const o=el('option',t);o.value=v;mode.append(o);}
 const status=el('small','Bouches-du-Rhône et Vaucluse · zoom local');const legend=el('div');legend.style.cssText='display:flex;flex-wrap:wrap;gap:5px;font:11px system-ui;margin:6px 0';const controls=el('div');controls.hidden=true;controls.append(mode,legend,status);root.append(label,controls);menu.append(root);
 function paintLegend(){legend.replaceChildren();for(const n of (mode.value==='night'?[50,55,60,65,70]:[55,60,65,70,75])){const b=el('span');b.style.cssText='white-space:nowrap;display:inline-flex;align-items:center;gap:3px';const sw=el('i');sw.style.cssText='width:11px;height:11px;background:rgb('+palette[n].join(',')+');display:inline-block';b.append(sw,document.createTextNode(n=== (mode.value==='night'?70:75)?'≥'+n:n+'–'+(n+5)));legend.append(b);}legend.append(el('span','dB(A) · maximum route/rail modélisé'));}
 function clear(){if(overlay&&map.hasLayer(overlay))map.removeLayer(overlay);overlay=null;}
 async function refresh(){const id=++epoch;clear();if(!active)return;paintLegend();if(map.getZoom()<12){status.textContent='Zoomez pour afficher les contours de bruit.';return;}status.textContent='Chargement…';try{const ind=await index(),b=map.getBounds(),tiles=viewportTiles(ind,[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()]);if(!active||id!==epoch)return;if(!tiles.length){status.textContent='Aucun contour intégré dans cette vue. Hors couverture ou hors contour.';return;}if(tiles.length>12){status.textContent='Zoomez davantage pour limiter le chargement.';return;}const groupData=await Promise.all(tiles.map(async t=>({...t,tile:(await group(t.y,ind.rows[String(t.y)]))[String(t.x)]})));if(!active||id!==epoch)return;overlay=window.L.layerGroup(groupData.map(t=>window.L.imageOverlay(image(t.tile,mode.value),[[t.y/10,t.x/10],[(t.y+1)/10,(t.x+1)/10]],{interactive:false,opacity:.8,className:'cim-bruit-image'})));overlay.addTo(map);status.textContent='Cerema 2022 · '+tiles.length+' tuile(s). Modèle, pas une mesure. Hors contour ≠ silence.';}catch{if(active&&id===epoch)status.textContent='Couche temporairement indisponible.';}}
 input.addEventListener('change',()=>{active=input.checked;controls.hidden=!active;refresh();});mode.addEventListener('change',refresh);map.on('moveend',()=>{if(active)refresh();});paintLegend();
}
window.CIMBruitTransport={mount};window.addEventListener('cim:ready',()=>setTimeout(init,0));if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(init,0),{once:true});else setTimeout(init,0);
})();
