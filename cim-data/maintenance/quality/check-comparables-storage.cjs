'use strict';
// Run from repository root; validates data transport and canonical index on every CI check.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),assert=require('node:assert/strict');
const root=path.join(process.cwd(),'cim-data','runtime','comparables-spatial');
const idx=JSON.parse(fs.readFileSync(path.join(root,'index.json')));
const names=idx.gzip_files||[];const files=fs.readdirSync(root);
assert.ok(Array.isArray(names)&&new Set(names).size===names.length);
const valid=/^(?:\d{2}|2[AB])\d{3}(?:-pieces|-dvf-ban-v2)?\.json$/;
let total=0,bytes=0,gzip=0,alternate=0,rows=0,piecesCount=0;
function load(n){
 assert.match(n,valid);let gz=names.includes(n),f=n+(gz?'.gz':'');
 assert.ok(files.includes(f),'fichier manquant '+f);
 if(gz)assert.ok(!files.includes(n),'doublon brut '+n);
 const raw=fs.readFileSync(path.join(root,f));return JSON.parse(gz?z.gunzipSync(raw):raw);
}
for(const n of names){assert.match(n,valid);assert.ok(files.includes(n+'.gz'));assert.ok(!files.includes(n));}
for(const f of files){if(f==='index.json')continue;assert.match(f.replace(/\.gz$/,''),valid);const n=f.replace(/\.gz$/,'');assert.equal(f.endsWith('.gz'),names.includes(n),'manifeste '+n);const d=load(n);assert.equal(d.code,n.slice(0,5));assert.ok(Array.isArray(d.rows)||Array.isArray(d.pieces));total++;gzip+=f.endsWith('.gz');bytes+=fs.statSync(path.join(root,f)).size;}
for(const [code,m] of Object.entries(idx.territories)){
 assert.ok([code+'.json',code+'-dvf-ban-v2.json'].includes(m.file));
 const d=load(m.file);assert.equal(d.rows.length,m.count);rows+=d.rows.length;
 if(m.file===code+'.json'){assert.equal(load(code+'-pieces.json').pieces.length,m.count);piecesCount++;}
 else {assert.deepEqual(d.fields,idx.fields);alternate++;}
}
assert.equal(gzip,names.length);
console.log(JSON.stringify({territories:Object.keys(idx.territories).length,alternate,piecesCount,rows,files:total,gzip,bytes,tests:'PASS'}));
