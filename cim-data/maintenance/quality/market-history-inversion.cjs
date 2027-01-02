'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const proofFile=path.join(__dirname,'market-history-proof-20270102.json'),proofBytes=fs.readFileSync(proofFile);
assert.equal(hash(proofBytes),'7ecf3439aed17fc1976e31a70b42e92b319c0931adcd6d51c3539522bdbead46','Manifeste historique original QA df2d7da');
const rows=JSON.parse(proofBytes.toString('utf8')),records=new Map(rows.map(r=>[r.path,r]));
assert.equal(rows.length,89);assert.equal(records.size,89);
assert.equal(rows.filter(r=>r.kind==='history').length,78);assert.equal(rows.filter(r=>r.kind==='compact').length,11);
assert.equal(rows.filter(r=>r.kind==='history').reduce((n,r)=>n+r.links,0),60);
for(const r of rows){assert(/^(?:cim-data\/marches\/)?[a-z0-9-]+\.html$/.test(r.path),r.path);assert(/^[a-f0-9]{64}$/.test(r.base_sha256)&&/^[a-f0-9]{64}$/.test(r.candidate_sha256),r.path);if(r.kind==='history'){assert(/^[a-f0-9]{64}$/.test(r.added_panel_sha256)&&/^[0-9]{5}$/.test(r.code)&&[0,3].includes(r.links),r.path);}}
function inverseHistory(raw,relativePath){
 const r=records.get(relativePath),panels=[...raw.matchAll(/<section class="panel" aria-labelledby="cim-histoire-longue">[\s\S]*?<\/section>/g)];
 if(!r){assert.equal(panels.length,0,relativePath+' panneau historique non autorisé');return raw;}
 assert.equal(hash(raw),r.candidate_sha256,relativePath+' candidat historique autorisé');
 assert.equal(r.kind,'history',relativePath+' type de preuve non historique');
 assert.equal(panels.length,1,relativePath+' nombre de panneaux historiques');
 const panel=panels[0][0];assert.equal(hash(panel),r.added_panel_sha256,relativePath+' panneau historique');
 let old=raw.replace(panel,'');if(r.links){const needle='href="/cim-data/explorateur.html?territoire='+r.code+'"';assert.equal(old.split(needle).length-1,3,relativePath+' nombre de liens autorisés');old=old.split(needle).join('href="/cim-data/explorateur.html"');}
 assert.equal(hash(old),r.base_sha256,relativePath+' inversion exacte historique');
 return old;
}
function verifyAll(root){
 for(const r of rows){const raw=fs.readFileSync(path.join(root,r.path),'utf8');if(r.kind==='history')inverseHistory(raw,r.path);else assert.equal(hash(raw),r.candidate_sha256,r.path+' candidat estimation autorisé');}
 console.log('PASS 89 candidats BLOG exacts, 78 inversions historiques et 60 liens autorisés avant vérifications précédentes');
}
module.exports={inverseHistory,verifyAll};
