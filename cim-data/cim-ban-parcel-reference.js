/* Declared official BAN/PCI links, separate from historical per-street search. */
(()=>{'use strict';
const base='runtime/ban-parcel-reference/',version='20261231-provence1',cache=new Map();
let cataloguePromise=null;
function catalogue(){
 if(!cataloguePromise)cataloguePromise=CIM317Fetch(base+'catalog.json?v='+version).then(r=>{if(!r.ok)throw Error('Catalogue BAN parcellaire indisponible');return r.json();}).then(j=>{if(j.schema!=='cim-ban-parcel-reference-catalogue-1'||!j.territoires)throw Error('Catalogue BAN parcellaire invalide');return j;}).catch(e=>{cataloguePromise=null;throw e;});
 return cataloguePromise;
}
async function bundle(code){
 const c=await catalogue(),m=c.territoires[code];if(!m)return null;
 if(m.file!==code+'.json.gz')throw Error('Référence BAN invalide');
 if(!cache.has(code)){
  const request=CIM317Fetch(base+m.file+'?v='+version).then(async r=>{if(!r.ok)throw Error('Dossier BAN parcellaire indisponible');const j=await window.CIMGzip.json(new Uint8Array(await r.arrayBuffer()));if(j.schema!=='cim-ban-parcel-reference-1'||j.code!==code||!j.byParcel||!j.addresses)throw Error('Dossier BAN parcellaire invalide');return j;}).catch(e=>{if(cache.get(code)===request)cache.delete(code);throw e;});
  cache.set(code,request);while(cache.size>4)cache.delete(cache.keys().next().value);
 }
 return cache.get(code);
}
window.CIMBanParcelReference={
 async addressesForParcel(code,idu){
  if(typeof code!=='string'||!/^13\d{3}$/.test(code)||typeof idu!=='string'||!new RegExp('^'+code+'\\d{3}[A-Z0-9]{2}\\d{4}$').test(idu))return [];
  const b=await bundle(code);if(!b)return [];
  const list=b.byParcel[idu]||[];
  if(!Array.isArray(list))throw Error('Index BAN parcellaire invalide');
  return list.map(id=>b.addresses[id]).filter(r=>Array.isArray(r)&&r.length===5&&r[0]&&typeof r[1]==='string'&&typeof r[2]==='string').map(r=>r.slice());
 }
};
})();
