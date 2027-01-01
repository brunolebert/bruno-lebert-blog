(()=>{
'use strict';
const ROOT='carte-scolaire/',VERSION='20261231-2026',LOCAL='https://data.haute-garonne.fr/api/explore/v2.1/catalog/datasets/sectorisation-colleges-classes-6eme';
const SOURCE='https://data.education.gouv.fr/explore/dataset/fr-en-carte-scolaire-colleges-publics/',ANN='https://www.data.gouv.fr/datasets/etablissements-scolaires-1er-et-2nd-degre/';
const ABBR={BD:'BOULEVARD',BLVD:'BOULEVARD',AV:'AVENUE',RTE:'ROUTE',CHE:'CHEMIN',CH:'CHEMIN',IMP:'IMPASSE',ALL:'ALLEE',PL:'PLACE',SQ:'SQUARE',ST:'SAINT',STE:'SAINTE'};
const validCode=c=>typeof c==='string'&&/^(?:\d{5}|2[AB]\d{3})$/.test(c);
const validUai=c=>typeof c==='string'&&/^\d{7}[A-Z]$/.test(c);
function norm(s){return (String(s??'').toUpperCase().replace(/Œ/g,'OE').replace(/Æ/g,'AE').normalize('NFD').replace(/[\u0300-\u036f]/g,'').match(/[A-Z0-9]+/g)||[]).map(x=>ABBR[x]||x).join(' ');}
function dep(code){if(!validCode(code))return null;return /^(97|98)/.test(code)?code.slice(0,3):code.slice(0,2);}
function number(v){const m=String(v??'').trim().match(/^(\d+)\s*(BIS|TER|QUATER|[A-Z])?$/i);if(!m)return null;const n=Number(m[1]);if(!Number.isInteger(n)||n<0||n>999999)return null;let suffix=String(m[2]||'').toUpperCase();suffix=({BIS:'B',TER:'T',QUATER:'Q'})[suffix]||suffix;return{n,suffix};}
function validateIndex(j){if(j?.schema!==1||j.edition!=='2026-10-09'||j.sector_year!==2026||!j.parts||!j.schools)throw Error('Index carte scolaire invalide');let rows=0,communes=0;for(const [d,m] of Object.entries(j.parts)){if(!/^(?:\d{2,3}|2[AB])$/.test(d)||m.file!==d+'.json.gz'||!Number.isInteger(m.source_rows)||!Number.isInteger(m.communes))throw Error('Index carte scolaire incomplet');rows+=m.source_rows;communes+=m.communes;}if(rows!==j.count_source_rows||communes!==j.communes)throw Error('Index carte scolaire incohérent');return j;}
function validateArea(a){if(!a||!Number.isInteger(a.n)||a.n<1||!Array.isArray(a.u)||!a.u.every(validUai)||!Array.isArray(a.un)||!a.un.every(validUai)||!Number.isInteger(a.i)||a.i<0||!a.s||typeof a.s!=='object')throw Error('Secteur invalide');return a;}
function matchRule(rule,num,postal,locality){
 if(!Array.isArray(rule)||rule.length!==8)throw Error('Règle invalide');
 const [lo,hi,p,ls,hs,u,zip,loc]=rule;if(!Number.isInteger(lo)||!Number.isInteger(hi)||lo>hi||![0,1,2].includes(p)||!validUai(u)||!/^([A-Z])?$/.test(ls)||!/^([A-Z])?$/.test(hs)||typeof zip!=='string'||typeof loc!=='string')throw Error('Règle invalide');
 if(num.n<lo||num.n>hi||(p===1&&num.n%2!==1)||(p===2&&num.n%2!==0)||zip&&postal&&zip!==postal||loc&&locality&&loc!==locality)return 0;
 // An alphabetical order of suffixes is not assumed. At a boundary, a differing suffix is an uncertainty.
 if((num.n===lo&&num.suffix!==ls)||(num.n===hi&&num.suffix!==hs)||zip&&!postal||loc&&!locality)return 1;
 return 2;
}
const unique=a=>[...new Set(a)].sort();
function resolve(area,a){
 if(!area)return{status:'absent',codes:[]};validateArea(area);
 const streets=Object.keys(area.s),mixed=area.u.length&&(streets.length||area.i);
 if(area.u.length&&!mixed)return{status:'commune',codes:unique(area.u)};
 const street=norm(a?.voie||a?.street),num=number(a?.numero||a?.housenumber),postal=/^\d{5}$/.test(a?.postcode||'')?a.postcode:'',locality=norm(a?.lieuDit||a?.lieu_dit);
 if(!street||!num)return{status:'need-address',codes:[]};
 const rules=area.s[street]||[];const exact=[],uncertain=[];
 for(const r of rules){const v=matchRule(r,num,postal,locality);if(v===2)exact.push(r[5]);else if(v===1)uncertain.push(r[5]);}
 if(!exact.length&&!uncertain.length)return{status:area.i?'unlocated':'unmatched',codes:[],other:area.i||0};
 const codes=unique([...exact,...uncertain,...(mixed?area.u:[])]);
 if(uncertain.length||mixed||area.i)return{status:'partial',codes,other:area.i||0};
 return{status:'address',codes:unique(exact)};
}
function pointOf(a,p){const o=p||a;if(!o||[o.longitude,o.latitude].some(v=>v==null||typeof v==='boolean'||typeof v==='string'&&!v.trim()))return null;const v=[Number(o.longitude),Number(o.latitude)];return v.every(Number.isFinite)&&v[0]>=-180&&v[0]<=180&&v[1]>=-90&&v[1]<=90?v:null;}
function localQuery(point){if(!point||!point.every(Number.isFinite)||point[0]<0||point[0]>3||point[1]<42||point[1]>45)throw Error('Point hors périmètre Haute-Garonne');return LOCAL+'/records?'+new URLSearchParams({where:"intersects(geo_shape, geom'POINT("+point[0]+" "+point[1]+")')",select:'uai,college,adresse',limit:'100'});}
function validateLocal(meta,data){const m=meta?.metas?.default;if(meta?.dataset_id!=='sectorisation-colleges-classes-6eme'||m?.license!=='Licence Ouverte v2.0 (Etalab)'||m.publisher!=='Conseil départemental de la Haute-Garonne'||typeof m.data_processed!=='string'||!/^20\d{2}-\d{2}-\d{2}T/.test(m.data_processed)||!Number.isInteger(data?.total_count)||!Array.isArray(data.results)||data.results.length!==data.total_count||data.total_count>100)throw Error('Source locale incomplète');const rows=new Map();for(const r of data.results){if(!validUai(r.uai)||typeof r.college!=='string'||!r.college.trim()||typeof r.adresse!=='string')throw Error('Collège local invalide');rows.set(r.uai,[r.college,r.adresse]);}return{rows:[...rows].sort(),date:m.data_processed};}
if(typeof module!=='undefined'&&module.exports){module.exports={norm,number,dep,validateIndex,validateArea,matchRule,resolve,pointOf,localQuery,validateLocal};return;}
let ip=null,schoolPromise=null;const cache=new Map();
async function request(url){const ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),16000);try{const r=await fetch(url,{signal:ctl.signal,credentials:'omit'});if(!r.ok)throw Error('Source HTTP '+r.status);return r;}finally{clearTimeout(t);}}
async function json(url){return(await request(url)).json();}
async function gzip(url){return window.CIMGzip.json(new Uint8Array(await(await request(url)).arrayBuffer()));}
async function index(){if(!ip)ip=json(ROOT+'index.json?v='+VERSION).then(validateIndex).catch(e=>{ip=null;throw e;});return ip;}
async function area(code){const j=await index(),d=dep(code),m=j.parts[d];if(!m)return null;if(!cache.has(d)){cache.set(d,gzip(ROOT+m.file+'?v='+VERSION).then(obj=>{if(!obj||Object.keys(obj).length!==m.communes)throw Error('Groupe incomplet');return obj;}).catch(e=>{cache.delete(d);throw e;}));while(cache.size>4)cache.delete(cache.keys().next().value);}return(await cache.get(d))[code]||null;}
async function schools(){if(!schoolPromise)schoolPromise=gzip(ROOT+'schools.json.gz?v='+VERSION).catch(e=>{schoolPromise=null;throw e;});return schoolPromise;}
const el=(tag,text)=>{const a=document.createElement(tag);if(text)a.textContent=text;return a;};
function link(p,title,url){const a=el('a',title);a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.style.cssText='display:block;color:#1263ad;margin-top:8px;font-size:13px';p.append(a);}
function schoolCard(p,code,row){const card=el('section');card.style.cssText='margin-top:7px;padding:8px;border:1px solid #d5e0eb;background:#f8fbff;border-radius:7px';card.append(el('strong',row?.[0]||'Établissement '+code));if(row?.[1]){const a=el('p',[row[1],row[3]].filter(Boolean).join(' · '));a.style.cssText='font-size:13px;margin:5px 0';card.append(a);}if(row?.length>=7&&(row[4]!=='OUVERT'||row[5]!=='Public'||row[6]!=='COLLEGE'))card.append(el('small','Annuaire : '+[row[4],row[5],row[6]].filter(Boolean).join(' · ')+' ; vérifier sa situation.'));if(row?.[0]){const more=el('details');more.append(el('summary','Référence officielle'),el('small','UAI : '+code));card.append(more);}p.append(card);}
function mount(parent,{code,address,parcel},isCurrent=()=>true){
 if(!validCode(code))return;const d=el('details');d.dataset.cimCarteScolaire='';d.style.cssText='margin:8px 0;padding:9px;border:1px solid #d5e0eb;border-radius:8px;background:#fff;color:#183a59';const s=el('summary','Collège public de secteur — entrée en 6e');s.style.cssText='cursor:pointer;min-height:32px;font-weight:650';const box=el('div');d.append(s,box);parent.append(d);
 d.addEventListener('toggle',async()=>{if(!d.open||d.dataset.state==='ready'||d.dataset.state==='loading')return;box.replaceChildren(el('p','Recherche du secteur de recrutement…'));d.dataset.state='loading';
 try{
  const a=address?.code===code?address:null,p=pointOf(a,parcel);const ind=await index();if(!d.isConnected||!isCurrent())return;
  box.replaceChildren();if(code.startsWith('31')&&!ind.parts['31']){
   if(!p){box.append(el('p','Précisez une adresse ou une parcelle : la carte de 6e de la Haute-Garonne est géographique.'));link(box,'Carte scolaire départementale','https://www.data.gouv.fr/datasets/sectorisation-des-colleges-classes-de-6eme');d.dataset.state='ready';return;}
   const [meta,data]=await Promise.all([json(LOCAL),json(localQuery(p))]);if(!d.isConnected||!isCurrent())return;const result=validateLocal(meta,data);box.append(el('p','Sectorisation départementale de 6e : résultat géographique au point sélectionné. Source actualisée le '+result.date.slice(0,10)+'.'));
   if(result.rows.length){for(const [u,row] of result.rows)schoolCard(box,u,row);}else box.append(el('p','Aucun secteur n’est retourné à ce point. Vérifiez auprès du département.'));
   link(box,'Source Haute-Garonne · carte de 6e','https://www.data.gouv.fr/datasets/sectorisation-des-colleges-classes-de-6eme');d.dataset.state='ready';
  }else{
   const r=resolve(await area(code),a);if(!d.isConnected||!isCurrent())return;const intro=el('p',r.status==='commune'?'Secteur publié pour la commune : aucun détail de rue nécessaire.':r.status==='address'?'Règles de secteur concordantes avec la rue, le numéro et la parité de l’adresse sélectionnée.':r.status==='partial'?'Correspondance partielle : limite de numéro, lieu-dit, code postal ou lignes de secteur non localisées. Les établissements ci-dessous sont à confirmer.':r.status==='need-address'?'Cette commune comporte des secteurs distincts. Sélectionnez une adresse avec numéro, plutôt que la seule parcelle.':r.status==='absent'&&['13055','75056','69123'].includes(code)?'Sélectionnez un arrondissement ou une adresse précise.':r.status==='absent'?'Aucune sectorisation publiée pour ce territoire dans le fichier national installé.':r.status==='unlocated'?'Des règles non localisées existent ; aucun collège de secteur certain ne peut être attribué à cette adresse.':'Aucune règle de rue et numéro ne concorde. Vérifiez l’adresse ou le service officiel.');intro.style.cssText='font-size:13px;margin:6px 0';box.append(intro);if(r.status==='address'&&a&&!a.banId)box.append(el('small','Adresse sélectionnée non confirmée par la BAN.'));
   if(r.codes.length){const dict=await schools();if(!d.isConnected||!isCurrent())return;for(const u of r.codes)schoolCard(box,u,dict?.[u]);if(r.codes.length>1)box.append(el('small','Plusieurs collèges figurent dans les règles correspondantes ; la décision d’affectation relève des services compétents.'));}
   box.append(el('small','Carte scolaire Éducation nationale, édition 9 octobre 2026. Annuaire des établissements, 20 octobre 2026.'));link(box,'Source officielle · carte scolaire',SOURCE);link(box,'Annuaire officiel des établissements',ANN);d.dataset.state='ready';
  }
  box.append(el('small','Il s’agit du secteur publié pour l’entrée en 6e, pas du collège le plus proche ni d’une garantie d’affectation. Vérifiez les règles de la rentrée concernée et les éventuelles dérogations.'));
 }catch{if(d.isConnected&&isCurrent()){box.replaceChildren(el('p','Source temporairement indisponible ou réponse incomplète. Aucun collège n’est déduit. Refermez puis rouvrez pour réessayer.'));link(box,'Consulter la carte scolaire officielle',SOURCE);d.dataset.state='error';}}
 });
}
window.CIMCarteScolaire={mount};
})();
