'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const tracked=cp.execFileSync('git',['ls-files','-z'],{maxBuffer:32*1024*1024}).toString().split('\0').filter(Boolean);
const LIMIT=1000000000,WARN=750000000,BLOCK=900000000;
let total=0,maxSize=0,maxPath='',oversize=0,large=0;const groups=new Map(),dirs=new Map(),issues=[];
for(const name of tracked){let stat;try{stat=fs.lstatSync(name);}catch(e){issues.push('Fichier suivi absent : '+name);continue;}if(!stat.isFile()&&!stat.isSymbolicLink()){issues.push('Type suivi non pris en charge : '+name);continue;}
 const bytes=stat.size;total+=bytes;if(bytes>maxSize){maxSize=bytes;maxPath=name;}if(bytes>100*1024*1024)oversize++;if(bytes>1000000)large++;
 const p=name.split('/'),group=name.startsWith('cim-data/runtime/')?p.slice(0,3).join('/'):p.length>1?p.slice(0,1).join('/'):'(racine)';
 const g=groups.get(group)||{bytes:0,count:0};g.bytes+=bytes;g.count++;groups.set(group,g);
 // Count files and immediate subdirectories, not cumulative descendants.
 for(let i=0;i<p.length;i++){const dir=p.slice(0,i).join('/')||'(racine)',set=dirs.get(dir)||new Set();set.add(p[i]);dirs.set(dir,set);}
}
const wide=[...dirs].map(([dir,set])=>({dir,count:set.size})).sort((a,b)=>b.count-a.count)[0]||{dir:'',count:0};
const m=n=>(n/1000000).toFixed(2)+' Mo';const biggest=[...groups].sort((a,b)=>b[1].bytes-a[1].bytes).slice(0,12);
const summary=['## Capacité du candidat','',tracked.length+' fichiers suivis ; '+total+' octets ('+m(total)+') ; marge théorique sous 1 Go : '+m(Math.max(0,LIMIT-total))+'. Borne prudente, et non taille exacte publiée.','Plus gros fichier : '+m(maxSize)+' ; '+large+' fichiers >1 Mo. Répertoire le plus large : '+wide.dir+' ('+wide.count+' entrées).','', '| Poste | Octets | Fichiers |','|---|---:|---:|',...biggest.map(([g,v])=>'| '+g+' | '+v.bytes+' | '+v.count+' |')].join('\n');
console.log(summary);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary+'\n');
if(total>=WARN)console.log('::warning title=Capacité Pages::Volume suivi aux trois quarts de la limite, prévoir la compression.');
if(wide.count>3000)console.log('::warning title=Structure Git::Répertoire au-delà de 3000 entrées.');
if(total>=BLOCK||oversize||issues.length){console.error('::error title=Capacité non conforme::'+(total>=BLOCK?'Marge de sécurité de 100 Mo entamée. ':'')+(oversize?'Fichier individuel >100 MiB. ':'')+issues.join('; '));process.exitCode=1;}
