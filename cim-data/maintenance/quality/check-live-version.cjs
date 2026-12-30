'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const assert=require('node:assert/strict');
const root=path.resolve('cim-data');
const base=new URL(process.env.CIM_BASE||'https://conseil-immobilier-marseille.fr');
const version=process.env.CIM_EXPECTED_SHA||'controle';
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const filename='explorateur.html';
const html=fs.readFileSync(path.join(root,filename),'utf8');
const paths=new Set([filename]);
for(const match of html.matchAll(/(?:src|href)=["']([^"']+)["']/g)){
 const raw=match[1];
 if(/^(?:https?:|\/\/|#|data:)/i.test(raw)) continue;
 const relative=raw.split(/[?#]/)[0];
 if(!/\.(?:js|css)$/i.test(relative))continue;
 const local=path.resolve(root,relative);
 assert(local.startsWith(root+path.sep),'Ressource hors périmètre : '+relative);
 assert(fs.existsSync(local),'Ressource locale absente : '+relative);
 paths.add(relative);
}
assert(paths.size>=10,'Périmètre de comparaison incomplet');
// All published ARCEP communal shards are small enough to verify exhaustively.
// Read from the checked-out exact reference, not a mutable live catalogue.
const fibreDir=path.join(root,'fibre-communes');
if(fs.existsSync(fibreDir)){
 const files=fs.readdirSync(fibreDir).filter(x=>/^(?:[0-9]{2,3}|2A|2B|catalogue)\.json$/.test(x)).sort();
 assert(files.includes('catalogue.json')&&files.length>=100,'Catalogue ARCEP incomplet');
 for(const f of files) paths.add('fibre-communes/'+f);
}

async function compare(file){
 const expected=sha(fs.readFileSync(path.join(root,file)));
 const url=new URL('/cim-data/'+file,base);
 url.searchParams.set('cim_qa',version);
 let last='';
 for(let attempt=0;attempt<5;attempt++){
  try{
   const r=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000),headers:{'Cache-Control':'no-cache','User-Agent':'CIM-Data-Quality/1.0'}});
   if(!r.ok){last='HTTP '+r.status;await r.body?.cancel();}
   else {const actual=sha(Buffer.from(await r.arrayBuffer())); if(actual===expected)return {file,ok:true,sha:expected};last='SHA servi '+actual+' != '+expected;}
  }catch(e){last=String(e);}
  if(attempt<4)await wait(10000);
 }
 return {file,ok:false,error:last};
}
(async()=>{
 const items=[...paths],results=[];
 for(let i=0;i<items.length;i+=4)results.push(...await Promise.all(items.slice(i,i+4).map(compare)));
 const failures=results.filter(r=>!r.ok);
 const summary=['## Concordance de la version publique','Référence : '+version, (results.length-failures.length)+'/'+results.length+' fichiers d’entrée et ressources locales conformes à l’octet.',...results.map(r=>'- '+r.file+' : '+(r.ok?'SHA256 '+r.sha:r.error))].join('\n');
 console.log(summary);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary+'\n');
 if(failures.length)throw Error(failures.length+' ressources publiques ne correspondent pas à la référence');
})().catch(e=>{console.error(e);process.exitCode=1;});

