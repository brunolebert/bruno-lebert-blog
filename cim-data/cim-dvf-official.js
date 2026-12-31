(()=>{
'use strict';
const base='dvf-official/',version='20261231-1',nf=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:0});
const codeOK=x=>typeof x==='string'&&/^(?:[0-9]{5}|2[AB][0-9]{3})$/.test(x);
function department(code){return codeOK(code)?code.slice(0,/^9[78]/.test(code)?3:2):null;}
function validIndex(c){return c?.schema==='cim-dvf-official-index-1'&&/^20\d\d-\d\d-\d\d$/.test(c.edition)&&/^20\d\d-\d\d-\d\d$/.test(c.period_start)&&/^20\d\d-\d\d-\d\d$/.test(c.period_end)&&c.period_start<c.period_end&&c.threshold===30&&c.parts&&c.source==='https://www.data.gouv.fr/datasets/statistiques-dvf';}
function validKind(k){return Array.isArray(k)&&k.length===4&&(k[0]===null||Number.isInteger(k[0])&&k[0]>0)&&k.slice(1,3).every(v=>v===null||Number.isInteger(v)&&v>0&&v<=100000)&&(k[0]>=30||k[1]===null&&k[2]===null)&&(k[3]===null||k[3]==='prix_source_hors_borne');}
function row(c,g,code){if(!validIndex(c)||g?.schema!=='cim-dvf-official-group-1'||g.edition!==c.edition||!g.rows)throw Error('Référentiel DVF statistique non conforme');const a=g.rows[code];if(!a)return null;if(!Array.isArray(a)||a.length!==3||typeof a[0]!=='string'||!a[0]||!validKind(a[1])||!validKind(a[2]))throw Error('Statistiques non conformes');return {name:a[0],apartments:a[1],houses:a[2],edition:c.edition,start:c.period_start,end:c.period_end,source:c.source};}
if(typeof module!=='undefined'&&module.exports){module.exports={department,validIndex,validKind,row};return;}
let indexPromise;const cache=new Map();
async function request(path,key){const r=await fetch(base+path+'?v='+encodeURIComponent(key),path==='index.json'?{cache:'no-cache'}:{});if(!r.ok)throw Error('Statistiques DVF HTTP '+r.status);return r.json();}
async function get(code){
 const dep=department(code);if(!dep)return null;
 indexPromise=indexPromise||request('index.json',version).catch(e=>{indexPromise=null;throw e;});const c=await indexPromise;if(!validIndex(c))throw Error('Index non conforme');
 const part=c.parts[dep];if(!part)return null;
 if(!/^[a-f0-9]{64}$/.test(part.sha256))throw Error('Empreinte invalide');
 let p=cache.get(dep);if(p)cache.delete(dep);else p=request(dep+'.json',part.sha256.slice(0,20)).catch(e=>{cache.delete(dep);throw e});cache.set(dep,p);while(cache.size>8)cache.delete(cache.keys().next().value);
 return row(c,await p,code);
}
const el=(tag,txt)=>{const a=document.createElement(tag);if(txt!==undefined)a.textContent=txt;return a;};
const date=s=>s.split('-').reverse().join('/');
function mount(parent,code,current){
 const box=el('section');box.setAttribute('data-cim-dvf-official','');box.style.cssText='margin-top:10px;color:#294968';box.dataset.state='loading';box.append(el('h3','Prix des ventes réalisées · repère sur cinq ans'),el('p','Recherche des statistiques communales officielles…'));parent.append(box);
 async function render(){
  try{
   const r=await get(String(code));if(!current()||!box.isConnected)return;box.replaceChildren(el('h3','Prix des ventes réalisées · repère sur cinq ans'));
   if(!r){box.append(el('p','Commune non renseignée dans le référentiel statistique officiel. Aucun prix extrapolé.'));box.dataset.state='unavailable';return;}
   box.append(el('p',r.name+' · du '+date(r.start)+' au '+date(r.end)));
   for(const [name,v] of [['Maisons',r.houses],['Appartements',r.apartments]]){
    const c=el('div');c.style.cssText='border-radius:11px;padding:11px;background:#edf5fb;margin-bottom:8px';c.append(el('strong',name));
    const price=el('div',v[2]===null?(v[0]===null?'Données non renseignées':v[0]<30?'Échantillon insuffisant':'Prix non qualifié'):nf.format(v[2])+' €/m²');price.style.cssText='font-size:22px;font-weight:850;margin:4px 0;color:#144d82';c.append(price);
    if(v[0]!==null)c.append(el('p',nf.format(v[0])+' ventes retenues'));if(v[1]!==null)c.append(el('p','Moyenne : '+nf.format(v[1])+' €/m²'));if(v[3])c.append(el('small','Une valeur source hors borne a été masquée.'));box.append(c);
   }
   const note=el('small','Source data.gouv.fr / DGFiP : statistiques agrégées de ventes, VEFA et adjudications, édition '+date(r.edition)+'. Seuil 30 par type. Ce repère sur cinq ans ne remplace ni un prix actuel ni une estimation. Les statistiques semestrielles et la carte des prix locaux ne sont pas encore intégrées ici.');box.append(note);
   const link=el('a','Source et méthode officielles DVF');link.href=r.source;link.target='_blank';link.rel='noopener noreferrer';link.style.cssText='display:block;margin:7px 0;font-weight:650;color:#1263ad';box.append(link);box.dataset.state='ready';
  }catch{if(!current()||!box.isConnected)return;box.replaceChildren(el('h3','Prix des ventes réalisées · repère sur cinq ans'),el('p','Statistiques officielles temporairement indisponibles.'));const retry=el('button','Réessayer');retry.type='button';retry.style.minHeight='44px';retry.addEventListener('click',()=>{retry.disabled=true;render();});box.append(retry);box.dataset.state='error';}
 }
 render();
}
window.CIMMarchesOfficiels={mount};
})();
