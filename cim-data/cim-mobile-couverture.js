(()=>{
'use strict';
const ROOT='mobile-couverture/',VERSION='20261231-4g2026t3',N=800,STEP=50,W=26000,H=24000,YMAX=7200000;
const OPS=['Orange','Bouygues Telecom','Free','SFR'],CLASSES=['Pas de couverture cartographiée','Couverture limitée','Bonne couverture','Très bonne couverture'];
const DESC=['Hors contour modélisé.','Internet mobile généralement possible à l’extérieur, probablement pas à l’intérieur.','Internet mobile généralement possible à l’extérieur et dans certains cas à l’intérieur.','Internet mobile généralement possible à l’extérieur et dans la plupart des cas à l’intérieur.'];
function pointOf(address,parcel){const obj=parcel||address;if(!obj||[obj.longitude,obj.latitude].some(v=>v==null||typeof v==='boolean'||typeof v==='string'&&!v.trim()))return null;const p=[Number(obj.longitude),Number(obj.latitude)];return p.every(Number.isFinite)&&p[0]>=-6&&p[0]<=10&&p[1]>=41&&p[1]<=52?p:null;}
function metropolitan(code){return /^(?:(?:0[1-9]|[1-8]\d|9[0-5])\d{3}|2[AB]\d{3})$/.test(String(code??''));}
function lambert(lon,lat){
 if(!Number.isFinite(lon)||!Number.isFinite(lat)||Math.abs(lat)>=90)throw Error('Point invalide');
 const n=.7256077650532670,c=11754255.426096,xs=700000,ys=12655612.049876,e=.0818191910428158;
 const phi=lat*Math.PI/180,gamma=n*(lon-3)*Math.PI/180,s=Math.sin(phi),L=Math.log(Math.tan(Math.PI/4+phi/2)*Math.pow((1-e*s)/(1+e*s),e/2)),r=c*Math.exp(-n*L);
 return[xs+r*Math.sin(gamma),ys-r*Math.cos(gamma)];
}
function locate(point){const [x,y]=lambert(...point),col=Math.floor(x/STEP),row=Math.floor((YMAX-y)/STEP);if(col<0||row<0||col>=W||row>=H)throw Error('Point hors grille métropolitaine');const gx=Math.floor(col/N),gy=Math.floor(row/N),offset=(row%N)*N+col%N;return{gx,gy,offset};}
function decode(v){if(!Number.isInteger(v)||v<0||v>255)throw Error('Valeur mobile invalide');return [0,1,2,3].map(i=>(v>>(i*2))&3);}
function validateIndex(index){
 const g=index?.grid;if(index?.schema!==1||index.edition!=='2026_T3'||index.technology!=='4G data'||index.projection!=='EPSG:2154'||g?.x0!==0||g.ymax!==YMAX||g.step!==STEP||g.width!==W||g.height!==H||g.tile!==N||JSON.stringify(index.operators)!=='["OF","BOUY","FREE","SFR0"]'||!index.groups||typeof index.groups!=='object')throw Error('Index couverture 4G invalide');
 for(const [k,v] of Object.entries(index.groups)){const m=k.match(/^(\d+)-(\d+)$/);if(!m||Number(m[1])>=Math.ceil(W/N)||Number(m[2])>=Math.ceil(H/N)||v.file!==k+'.bin.gz'||!Number.isInteger(v.bytes)||v.bytes<1||v.bytes>1000000||!/^[a-f0-9]{64}$/.test(v.sha256))throw Error('Index couverture 4G incomplet');}return index;
}
function readCell(group,p){if(!(group instanceof Uint8Array)||group.length!==N*N+8||group[0]!==67||group[1]!==52||group[2]!==71||group[3]!==49||group[4]+256*group[5]!==p.gx||group[6]+256*group[7]!==p.gy||!Number.isInteger(p.offset)||p.offset<0||p.offset>=N*N)throw Error('Groupe couverture 4G invalide');const row=Math.floor(p.offset/N),col=p.offset%N;let v=0;for(let r=0;r<=row;r++)v^=group[8+r*N+col];return decode(v);}
if(typeof module!=='undefined'&&module.exports){module.exports={pointOf,metropolitan,lambert,locate,decode,validateIndex,readCell};return;}
let ip=null;const cache=new Map();
async function index(){if(!ip)ip=fetch(ROOT+'index.json?v='+VERSION).then(r=>{if(!r.ok)throw Error('Index indisponible');return r.json();}).then(validateIndex).catch(e=>{ip=null;throw e;});return ip;}
async function sample(point){const p=locate(point),ind=await index(),key=p.gx+'-'+p.gy,meta=ind.groups[key];if(!meta)return[0,0,0,0];if(!cache.has(key)){cache.set(key,fetch(ROOT+meta.file+'?v='+VERSION).then(async r=>{if(!r.ok)throw Error('Groupe indisponible');return window.CIMGzip.raw(new Uint8Array(await r.arrayBuffer()));}).catch(e=>{cache.delete(key);throw e;}));while(cache.size>3)cache.delete(cache.keys().next().value);}return readCell(await cache.get(key),p);}
const el=(tag,text)=>{const a=document.createElement(tag);if(text)a.textContent=text;return a;};
function sourceLink(p){const a=el('a','Voir la carte officielle Mon réseau mobile');a.href='https://monreseaumobile.arcep.fr/';a.target='_blank';a.rel='noopener noreferrer';a.style.cssText='display:block;color:#1263ad;margin-top:8px';p.append(a);}
function mount(parent,{code,address,parcel},isCurrent=()=>true){
 const point=pointOf(address,parcel);if(!point||!metropolitan(code))return;const d=el('details');d.dataset.cimMobileCouverture='';d.style.cssText='margin:8px 0;padding:9px;border:1px solid #d5e0eb;border-radius:8px;background:#fff;color:#183a59';const s=el('summary','Couverture 4G estimée à cet endroit');s.style.cssText='cursor:pointer;min-height:32px;font-weight:650';const box=el('div');d.append(s,box);parent.append(d);
 d.addEventListener('toggle',async()=>{if(!d.open||d.dataset.state==='ready'||d.dataset.state==='loading')return;box.replaceChildren(el('p','Consultation de la couverture théorique…'));d.dataset.state='loading';try{const vals=await sample(point);if(!d.isConnected||!isCurrent())return;box.replaceChildren();const info=el('p','Carte de couverture théorique des opérateurs publiée par l’Arcep, au 30 septembre 2026. Maille de 50 m autour du point de référence.');info.style.cssText='font-size:13px;margin:6px 0';box.append(info);
 const list=el('div');list.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:7px';for(let i=0;i<4;i++){const c=vals[i],card=el('section');card.style.cssText='min-width:0;border:1px solid #d5e0eb;border-radius:7px;padding:8px;background:#f8fbff';card.append(el('strong',OPS[i]));const v=el('p',CLASSES[c]);v.style.cssText='font-weight:650;font-size:13px;color:'+['#52677b','#a35b14','#226995','#23754a'][c]+';margin:5px 0';card.append(v,el('small',DESC[c]));list.append(card);}box.append(list);
 const limit=el('small','Il s’agit d’une simulation de réception 4G Internet, pas d’une mesure réelle, d’une vitesse garantie ni d’une carte 5G. La réception peut changer selon les murs, l’étage, la charge du réseau et le téléphone. Hors contour modélisé ne signifie pas une impossibilité certaine.');limit.style.cssText='display:block;color:#52677b;margin-top:7px';box.append(limit);sourceLink(box);d.dataset.state='ready';
 }catch{if(d.isConnected&&isCurrent()){box.replaceChildren(el('p','Source temporairement indisponible ou point hors couverture de cette grille. Aucun résultat n’est déduit. Refermez puis rouvrez pour réessayer.'));sourceLink(box);d.dataset.state='error';}}});
}
window.CIMMobileCouverture={mount};
})();
