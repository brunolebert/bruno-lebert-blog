'use strict';
const {execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const GITHUB_PAGES_WORKFLOW=262367117;
const timestamp=/^\d{4}-\d{2}-\d{2}T[\d:.]+Z /;
function checkoutSha(log){
 const lines=log.split(/\r?\n/).map(x=>x.replace(timestamp,''));
 const target='[command]/usr/bin/git log -1 --format=%H',start=lines.indexOf('##[group]Run actions/checkout@v7.0.1');
 // The exact action version can evolve; only accept the checkout step's git command before the build step.
 const checkout=start>=0?start:lines.findIndex(x=>/^##\[group\]Run actions\/checkout@/.test(x));
 if(checkout<0)return null;
 const bounded=lines.slice(checkout+1);
 const end=bounded.findIndex(x=>/^##\[group\]Run actions\/jekyll-build-pages@/.test(x));
 if(end<0)return null;
 const segment=bounded.slice(0,end);
 const results=[];for(let i=0;i<segment.length-1;i++)if(segment[i]===target&&/^[a-f0-9]{40}$/.test(segment[i+1]))results.push(segment[i+1]);
 return results.length===1?results[0]:null;
}
function isPagesRun(r){return r?.name==='pages build and deployment'&&String(r.workflow_id)===String(GITHUB_PAGES_WORKFLOW)&&r.head_branch==='main'&&r.event==='dynamic';}
function jobsOK(jobs){const builds=jobs.filter(j=>j.name==='build'&&j.status==='completed'&&j.conclusion==='success'),deploys=jobs.filter(j=>j.name==='deploy'&&j.status==='completed'&&j.conclusion==='success');return builds.length===1&&deploys.length===1?builds[0]:null;}
module.exports={checkoutSha,isPagesRun,jobsOK};
if(require.main===module){
 const token=process.env.GH_TOKEN;assert(token,'Jeton éphémère Actions lecture absent');
 const repo=process.env.GITHUB_REPOSITORY;assert(/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repo),'Dépôt invalide');
 const isMain=process.env.GITHUB_REF==='refs/heads/main';
 const getMain=()=>execFileSync('git',['ls-remote','origin','refs/heads/main'],{encoding:'utf8'}).trim().split(/\s+/)[0];
 const sha=isMain?process.env.GITHUB_SHA:getMain();assert(/^[a-f0-9]{40}$/.test(sha),'SHA de déploiement invalide');
 const root='https://api.github.com/repos/'+repo+'/actions';
 const headers={Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'CIM-Data-Quality/1.0'};
 const deadline=Date.now()+12*60*1000,nap=ms=>new Promise(r=>setTimeout(r,ms)),checked=new Map();
 async function api(url){const r=await fetch(url,{headers,signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('API Actions HTTP '+r.status);return r.json();}
 function endpoint(exact){const u=new URL(root+'/runs');u.searchParams.set('event','dynamic');u.searchParams.set('per_page',exact?'50':'10');if(exact)u.searchParams.set('head_sha',sha);else u.searchParams.set('branch','main');return u;}
 async function checkoutFromJob(job){
  // GitHub returns a temporary signed redirect. Fetch follows it without forwarding Authorization to a different origin.
  const r=await fetch(root+'/jobs/'+job.id+'/logs',{headers,signal:AbortSignal.timeout(20000)});
  if(!r.ok||!r.body)throw Error('Journal checkout indisponible '+r.status);
  const reader=r.body.getReader(),dec=new TextDecoder();let text='',bytes=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>512*1024)break;text+=dec.decode(value,{stream:true});if(/##\[group\]Run actions\/jekyll-build-pages@/.test(text))break;}}finally{await reader.cancel().catch(()=>{});}
  return checkoutSha(text);
 }
 async function checkedRun(r){
  if(checked.has(r.id))return checked.get(r.id);
  const jobs=await api(root+'/runs/'+r.id+'/jobs?per_page=50'),job=jobsOK(jobs.jobs||[]);
  if(!job)return null;
  const actual=await checkoutFromJob(job);checked.set(r.id,actual);return actual;
 }
 (async()=>{
  console.log('Attente Pages pour '+sha+(isMain?' (publication)':' (témoin préproduction main)'));
  while(Date.now()<deadline){
   // An advanced reference invalidates a current public comparison.
   assert.equal(getMain(),sha,'Branche principale modifiée pendant le contrôle');
   const exact=(await api(endpoint(true))).workflow_runs||[],recent=(await api(endpoint(false))).workflow_runs||[];
   const seen=new Set(),runs=[...exact,...recent].filter(r=>isPagesRun(r)&&!seen.has(r.id)&&seen.add(r.id)).sort((a,b)=>b.id-a.id);
   // Latest Pages run takes precedence. Do not treat any old successful run as the current deployed reference.
   const run=runs[0];
   if(run?.status==='completed'){
    if(run.head_sha===sha)assert.equal(run.conclusion,'success','Déploiement Pages '+run.id+' non réussi');
    if(run.conclusion==='success'){
     const actual=await checkedRun(run);
     if(actual===sha){
      const message='Déploiement confirmé : '+run.id+' / checkout '+sha+(run.head_sha!==sha?' ; métadonnée de déclenchement différente '+run.head_sha:'')+' ; comparaison des octets obligatoire après ce contrôle.';
      console.log(message);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,message+'\n');return;
     }
     console.log('Déploiement '+run.id+' : checkout '+(actual||'non prouvé')+' ; attente du SHA cible');
    }
   }else console.log(run?'Déploiement '+run.id+' : '+run.status:'Déploiement pas encore visible');
   await nap(20000);
  }
  throw Error('Aucun déploiement Pages avec checkout prouvé pour '+sha+' après 12 minutes');
 })().catch(e=>{console.error(e.message);process.exitCode=1;});
}
