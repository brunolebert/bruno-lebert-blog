(()=>{
'use strict';
const COUNTS=Object.freeze({"77058":5,"77083":7,"77108":16,"77284":24,"77288":15,"77373":11,"77445":9,"77514":6,"78146":13,"78158":14,"78172":15,"78208":8,"78297":9,"78311":14,"78361":20,"78423":16,"78440":12,"78490":12,"78498":17,"78517":10,"78551":20,"78586":22,"78621":12,"78646":36,"91103":7,"91174":17,"91201":11,"91223":9,"91228":29,"91377":13,"91477":9,"91521":12,"91549":15,"91657":10,"91691":7,"95063":11,"95127":27,"95176":6,"95203":10,"95219":12,"95252":16,"95268":15,"95277":12,"95280":11,"95306":9,"95500":10,"95582":10,"95585":25,"95607":13,"95680":14});
const own=(o,k)=>typeof k==='string'&&Object.prototype.hasOwnProperty.call(o,k);
function has(code){return own(COUNTS,code);}
function validate(j){
 if(j?.schema!=='cim-prix-iris-extra-geometry-1'||!j.territories||Object.keys(j.territories).length!==Object.keys(COUNTS).length)throw Error('Catalogue IRIS supplémentaire incompatible');
 for(const [code,n] of Object.entries(COUNTS)){
  const fs=j.territories[code];if(!Array.isArray(fs)||fs.length!==n)throw Error('Couverture IRIS incomplète '+code);
  const seen=new Set();for(const f of fs){const p=f?.properties;if(f.type!=='Feature'||p?.territoire!==code||p.scope!=='IRIS'||typeof p.nom!=='string'||typeof p.code!=='string'||!p.code.startsWith(code)||!/^[0-9]{9}$/.test(p.code)||seen.has(p.code)||!['Polygon','MultiPolygon'].includes(f.geometry?.type)||!Array.isArray(f.geometry.coordinates))throw Error('Contour IRIS invalide '+code);seen.add(p.code);}
 }
 return j;
}
if(typeof module!=='undefined'&&module.exports){module.exports={has,validate,COUNTS};return;}
let pending=null;function load(code){if(!has(code))return Promise.reject(Error('Territoire non couvert par cette extension'));
 if(!pending)pending=fetch('prix-iris-extra-geometrie.json.gz?v=20270101-idf50').then(async r=>{if(!r.ok)throw Error('Contours IRIS HTTP '+r.status);return window.CIMGzip.json(new Uint8Array(await r.arrayBuffer()));}).then(validate).catch(e=>{pending=null;throw e;});
 return pending.then(j=>j.territories[code]);
}
window.CIMIrisPriceExtra={has,load};
})();
