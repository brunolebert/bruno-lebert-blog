'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
const base=new URL(process.env.CIM_BASE||'https://conseil-immobilier-marseille.fr');
const allowed=base.origin;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function get(url,method='GET'){
 for(let attempt=0;attempt<2;attempt++){
  try{const r=await fetch(url,{method,redirect:'follow',signal:AbortSignal.timeout(20000),headers:{'User-Agent':'CIM-Data-Quality/1.0 (controle de disponibilite du site)'}});
   if(r.status>=500&&attempt===0){await r.body?.cancel();await sleep(1000);continue;}return r;
  }catch(e){if(attempt)throw e;await sleep(1000);}
 }
}
function locs(xml){return [...xml.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi)].map(x=>x[1].trim().replace(/&amp;/g,'&'));}
async function main(){
 const sitemap=new URL('/sitemap.xml',base),root=await get(sitemap);assert.equal(root.status,200,'sitemap HTTP');const xml=await root.text();assert(/<(urlset|sitemapindex)\b/i.test(xml),'Sitemap XML invalide');
 const discovered=locs(xml),urls=new Set();assert(discovered.length>0&&discovered.length<=1000,'Sitemap vide ou taille inattendue');
 if(/<sitemapindex\b/i.test(xml)){for(let u of discovered){assert.equal(new URL(u).origin,allowed,'Sitemap externe inattendu');const r=await get(u);assert.equal(r.status,200);const s=await r.text();assert(/<urlset\b/i.test(s),'Sitemap enfant invalide');for(let loc of locs(s))urls.add(loc);}}else for(let u of discovered)urls.add(u);
 assert(urls.size>0&&urls.size<=1500,'Périmètre URL inattendu');
 for(let u of urls)assert.equal(new URL(u).origin,allowed,'URL externe dans sitemap');
 for(let p of ['/','/cim-data/','/cim-data/explorateur.html','/robots.txt'])urls.add(new URL(p,base).href);
 const failures=[],redirects=[],success=[];const work=[...urls];let cursor=0;
 async function worker(){while(cursor<work.length){const u=work[cursor++];try{let r=await get(u,'HEAD');if([405,501].includes(r.status)){await r.body?.cancel();r=await get(u,'GET');}
  const final=new URL(r.url);if(r.status!==200||final.origin!==allowed)failures.push({url:u,status:r.status,final:r.url});
  else{success.push(u);if(r.redirected)redirects.push({url:u,final:r.url});}
  await r.body?.cancel();
 }catch(e){failures.push({url:u,error:String(e)});}}}
 await Promise.all(Array.from({length:4},worker));
 const summary=['## Disponibilité BLOG et CIM Data','',success.length+' / '+work.length+' URL HTTP 200 sur le domaine attendu.',redirects.length+' redirections internes ; '+failures.length+' échecs.',...failures.map(x=>'- '+JSON.stringify(x)),...redirects.slice(0,20).map(x=>'- Redirection : '+x.url+' → '+x.final)].join('\n');
 console.log(summary);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary+'\n');
 if(failures.length){console.error('::error title=Disponibilité publique::'+failures.length+' URL non conformes');process.exitCode=1;}
}
main().catch(e=>{console.error(e);process.exitCode=1});
