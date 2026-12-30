'use strict';
const {execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const token=process.env.GH_TOKEN;
assert(token,'Jeton éphémère Actions lecture absent');
const repo=process.env.GITHUB_REPOSITORY;
assert(/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repo),'Dépôt invalide');
const isMain=process.env.GITHUB_REF==='refs/heads/main';
const sha=isMain?process.env.GITHUB_SHA:execFileSync('git',['ls-remote','origin','refs/heads/main'],{encoding:'utf8'}).trim().split(/\s+/)[0];
assert(/^[a-f0-9]{40}$/.test(sha),'SHA de déploiement invalide');
const endpoint=new URL('https://api.github.com/repos/'+repo+'/actions/runs');
endpoint.searchParams.set('head_sha',sha);
endpoint.searchParams.set('event','dynamic');
endpoint.searchParams.set('per_page','50');
const deadline=Date.now()+12*60*1000;
const nap=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 console.log('Attente Pages pour '+sha+(isMain?' (publication)':' (témoin préproduction main)'));
 while(Date.now()<deadline){
  const r=await fetch(endpoint,{headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'CIM-Data-Quality/1.0'},signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error('API Actions HTTP '+r.status);
  const data=await r.json();
  const runs=(data.workflow_runs||[]).filter(x=>x.name==='pages build and deployment'&&x.head_sha===sha).sort((a,b)=>b.id-a.id);
  const run=runs[0];
  if(run?.status==='completed'){
   assert.equal(run.conclusion,'success','Déploiement Pages '+run.id+' non réussi');
   const message='Déploiement confirmé : '+run.id+' / SHA '+sha;
   console.log(message);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,message+'\n');
   return;
  }
  console.log(run?'Déploiement '+run.id+' : '+run.status:'Déploiement pas encore visible');
  await nap(20000);
 }
 throw Error('Aucun déploiement Pages réussi pour '+sha+' après 12 minutes');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
