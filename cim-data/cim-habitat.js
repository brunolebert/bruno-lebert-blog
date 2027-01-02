(()=>{
'use strict';
const base='habitat/',version='20261231-habitat1',nf=new Intl.NumberFormat('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2}),ni=new Intl.NumberFormat('fr-FR');
const codeOK=x=>typeof x==='string'&&/^(?:[0-9]{5}|2[AB][0-9]{3})$/.test(x);
function department(code){return codeOK(code)?code.slice(0,/^9[78]/.test(code)?3:2):null;}
function abcCode(code){
 if(/^132(?:0[1-9]|1[0-6])$/.test(code))return '13055';
 if(/^751(?:0[1-9]|1[0-9]|20)$/.test(code))return '75056';
 if(/^6938[1-9]$/.test(code))return '69123';return code;
}
const isParent=code=>['13055','75056','69123'].includes(code);
const zones=['A bis','A','B1','B2','C'];
const attrib='Estimations ANIL, à partir des données du Groupe SeLoger et de leboncoin';
function validIndex(c,type){
 if(!c||!c.parts||!Number.isInteger(c.rows)||c.rows<34000)return false;
 return type==='abc'?c.schema==='cim-abc-index-1'&&c.source==='https://www.data.gouv.fr/datasets/liste-des-communes-selon-le-zonage-abc'&&typeof c.effective==='string'&&c.edition===c.effective:c.schema==='cim-loyers-index-1'&&/^20\d\d$/.test(c.edition)&&c.source==='https://www.data.gouv.fr/datasets/carte-des-loyers-indicateurs-de-loyers-dannonce-par-commune-en-'+c.edition&&c.attribution===attrib&&c.requires_documentation_qualification===false&&Array.isArray(c.reference_surfaces)&&c.reference_surfaces.length===4&&c.reference_surfaces.every(x=>Number.isInteger(x)&&x>0&&x<500);
}
const int=x=>Number.isInteger(x);
function validRent(x){
 return Array.isArray(x)&&x.length===8&&x.every(int)&&x[1]>0&&x[1]<=x[0]&&x[0]<=x[2]&&x[2]<20000&&[0,1,2].includes(x[3])&&x[4]>=0&&x[5]>=x[4]&&x[6]>=0&&x[6]<=1000&&x[7]>=0&&x[7]<=7;
}
function row(c,g,code,type){
 if(!validIndex(c,type)||g?.schema!==('cim-'+(type==='abc'?'abc':'loyers')+'-group-1')||g.edition!==c.edition||!g.rows)throw Error('Référentiel habitat non conforme');
 const x=g.rows[code];if(x==null)return null;
 if(!Array.isArray(x)||typeof x[0]!=='string'||!x[0])throw Error('Données habitat non conformes');
 if(type==='abc'){if(x.length!==2||!zones.includes(x[1]))throw Error('Zone non conforme');return {name:x[0],zone:x[1],effective:c.effective,source:c.source};}
 if(x.length!==5||!x.slice(1).every(validRent))throw Error('Loyer non conforme');
 return {name:x[0],types:x.slice(1),edition:c.edition,period:c.period,geography:c.geography,source:c.source,surfaces:c.reference_surfaces};
}
function monthlyRent(r,surface){return validRent(r)&&Number.isInteger(surface)&&surface>0&&surface<500?Math.round(r[0]*surface/100):null;}
if(typeof module!=='undefined'&&module.exports){module.exports={department,abcCode,isParent,validIndex,validRent,row,monthlyRent};return;}
const indexes=new Map(),parts=new Map();
async function request(path,key){const r=await fetch(base+path+'?v='+encodeURIComponent(key),path.endsWith('index.json')?{cache:'no-cache'}:{});if(!r.ok)throw Error('Habitat HTTP '+r.status);return path.endsWith('.gz')?window.CIMGzip.json(new Uint8Array(await r.arrayBuffer())):r.json();}
async function get(code,type){
 const d=department(code);if(!d)return null;
 if(!indexes.has(type))indexes.set(type,request(type+'/index.json',version).catch(e=>{indexes.delete(type);throw e;}));
 const c=await indexes.get(type);if(!validIndex(c,type))throw Error('Index habitat non conforme');
 const part=c.parts[d];if(!part)return null;if(!/^[a-f0-9]{64}$/.test(part.sha256))throw Error('Empreinte invalide');
 const key=type+'/'+d;let p=parts.get(key);if(p)parts.delete(key);else p=request(key+'.json.gz',part.sha256.slice(0,20)).catch(e=>{parts.delete(key);throw e;});parts.set(key,p);
 while(parts.size>8)parts.delete(parts.keys().next().value);
 return row(c,await p,code,type);
}
const el=(tag,txt)=>{const a=document.createElement(tag);if(txt!==undefined)a.textContent=txt;return a;};
const scope=['commune ou arrondissement','groupe de communes comparables','intercommunalité'];
const typeNames=['Appartements','Appartements 1–2 pièces','Appartements 3 pièces ou plus','Maisons'];
const price=x=>nf.format(x/100)+' €/m²/mois CC';
function line(parent,label,value){const p=el('p');p.style.cssText='margin:5px 0;font-size:13px';p.append(el('strong',label+' : '),document.createTextNode(value));parent.append(p);}
function link(parent,label,url){const a=el('a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.style.cssText='display:block;margin:7px 0;font-weight:650;color:#1263ad';parent.append(a);}
function rentCard(parent,name,r,surface,detail=false){
 const box=el('div');box.style.cssText='border-radius:11px;padding:10px;background:#edf5fb;margin-bottom:8px';box.append(el('strong',name));
 const total=monthlyRent(r,surface);const p=el('div','≈ '+ni.format(total)+' €/mois CC');p.dataset.cimRentMonthly=String(total);p.style.cssText='font-size:20px;font-weight:850;margin:4px 0;color:#144d82';box.append(p);
 box.append(el('small',price(r[0])+' · Bien type non meublé de '+surface+' m² · estimation '+scope[r[3]]));
 if(r[3]!==0)box.append(el('p','Ce n’est pas une estimation propre à cette commune.'));
 if(r[7]){const n=el('p','Repère à manier avec prudence');n.style.cssText='color:#80500d;font-weight:650;margin:5px 0';box.append(n);}
 if(detail){
  line(box,'Intervalle de prédiction à 95%',nf.format(r[1]/100)+' à '+nf.format(r[2]/100)+' €/m²/mois CC');
  line(box,'Observations dans la commune',ni.format(r[4]));line(box,'Observations dans la maille',ni.format(r[5]));
  if(r[7]){const reasons=[];if(r[7]&1)reasons.push('moins de 30 observations dans la commune');if(r[7]&2)reasons.push('R² inférieur à 0,5');if(r[7]&4)reasons.push('intervalle très large (écart supérieur au loyer central)');box.append(el('small',reasons.join(' ; ')+'.'));}
 }
 parent.append(box);
}
function mount(parent,code,current){
 if(!codeOK(code))return;
 const d=el('details');d.dataset.cimHabitat='';d.style.cssText='border-top:1px solid #d5e0eb;margin:12px 0;padding-top:10px;color:#294968';const summary=el('summary','Loyers et zonage du logement');summary.style.cssText='font-size:14px;font-weight:700;cursor:pointer;padding:7px 0;min-height:32px';const result=el('div');result.setAttribute('aria-live','polite');d.append(summary,result);parent.append(d);let loaded=false,seq=0;
 async function render(){const mine=++seq;d.dataset.state='loading';result.replaceChildren(el('p','Recherche des repères communaux…'));
  const [a,l]=await Promise.all([get(abcCode(code),'abc').then(value=>({value})).catch(()=>({error:true})),isParent(code)?Promise.resolve({value:null}):get(code,'loyers').then(value=>({value})).catch(()=>({error:true}))]);
  if(mine!==seq||!current()||!d.isConnected||!d.open)return;result.replaceChildren();
  const r=l.value;
  if(r){
   result.append(el('h3','Loyers d’annonce modélisés · '+r.period));result.append(el('p',r.name+' · €/m² par mois, charges comprises'));
   rentCard(result,typeNames[0],r.types[0],r.surfaces[0]);rentCard(result,typeNames[3],r.types[3],r.surfaces[3]);
   const advanced=el('details');advanced.append(el('summary','Petites et grandes typologies, fourchettes et fiabilité'));for(let i=0;i<4;i++)rentCard(advanced,typeNames[i],r.types[i],r.surfaces[i],true);result.append(advanced);
   const note=el('p',attrib+'. Géographie au '+r.geography+'. Le montant mensuel est le repère au m² multiplié par la surface du bien type, arrondi à l’euro. Il s’agit d’un repère statistique, ni d’un loyer signé, ni d’un loyer de référence légal, ni d’un rendement locatif.');note.style.cssText='font-size:12px;line-height:1.45';result.append(note);link(result,'Source et méthode de la Carte des loyers',r.source);
  }else if(isParent(code))result.append(el('p','Dans cette ville, les données ANIL sont publiées par arrondissement. Sélectionnez-en un pour voir ses loyers ; aucun loyer global n’est créé à partir de moyennes d’arrondissements.'));
  else result.append(el('p',l.error?'Loyers temporairement indisponibles.':'Loyers non renseignés dans cette édition ; aucun loyer extrapolé.'));
  const abc=a.value;
  if(abc){const h=el('p');h.append(el('strong','Zone ABC : '+abc.zone),el('br'),document.createTextNode(abc.name+' · en vigueur depuis le '+abc.effective));result.append(h);
   result.append(el('small','Classement communal utilisé pour plusieurs aides au logement. Ce zonage ne confirme pas à lui seul un droit au PTZ, une réduction de TVA ou une éligibilité à un programme.'));link(result,'Vérifier le PTZ avec le simulateur officiel','https://www.service-public.gouv.fr/simulateur/calcul/zonePTZ');link(result,'Source officielle du zonage ABC',abc.source);
  }else result.append(el('p',a.error?'Zonage ABC temporairement indisponible.':'Zone ABC non renseignée dans le référentiel publié.'));
  if(a.error||l.error){d.dataset.state='error';result.append(el('small','Fermez puis rouvrez le volet pour réessayer.'));}else{loaded=true;d.dataset.state=abc||r?'ready':'unavailable';}
 }
 d.addEventListener('toggle',()=>{if(d.open&&!loaded)render();else if(!d.open)seq++;});
}
window.CIMHabitat={mount};
})();
