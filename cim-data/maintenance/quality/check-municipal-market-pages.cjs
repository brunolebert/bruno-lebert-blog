'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const history=require('./market-history-inversion.cjs');
const root=process.env.CIM_ROOT||path.resolve('cim-data'),m=require(path.resolve(root,'cim-municipal-prices.js')),manifest=JSON.parse(fs.readFileSync(path.join(root,'maintenance/municipal-market-pages/manifest.json'))),hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#x27;');
const fmt=x=>new Intl.NumberFormat('fr-FR',{maximumFractionDigits:0}).format(x),price=x=>x.mediane===null?'—':fmt(x.mediane)+' €/m²';
const norm=s=>s.replace(/\s/g,'');let count=0;assert.equal(Object.keys(manifest).length,7);
for(const [file,p] of Object.entries(manifest)){
 const city=file.replace('.html',''),raw=history.inverseHistory(fs.readFileSync(path.join(root,'marches',file),'utf8'),'cim-data/marches/'+file),blocks=[...raw.matchAll(/<!-- CIM-MUNICIPAL-MARKETS START -->(.*?)<!-- CIM-MUNICIPAL-MARKETS END -->/gs)];assert.equal(blocks.length,1);const [full,block]=blocks[0];assert.equal(hash(raw),p.candidate_sha256);assert.equal(hash(full),p.block_sha256);assert.equal(hash(raw.replace(full,'')),p.source_sha256);
 const meta=m.META[p.code];assert(meta);const read=f=>JSON.parse(fs.readFileSync(path.join(root,f),'utf8'));
 const d=p.license==='ODbL 1.0'?m.validate(p.code,m.joinOdbl(p.code,read('decoupages-municipaux-odbl/'+city+'-contours.geojson'),read('decoupages-municipaux-odbl/'+city+'-prix.json'))):m.validate(p.code,read('decoupages-municipaux/'+meta.file));
 const rows=[...block.matchAll(/<tr data-municipal-id="([^"]+)"><th scope="row"><a href="([^"]+)">([^<]+)<\/a><\/th><td>([^<]+)<\/td><td>([^<]+)<\/td><td>([^<]+)<\/td><td>([^<]+)<\/td><\/tr>/g)];assert.equal(rows.length,p.count);assert.equal(new Set(rows.map(x=>x[1])).size,p.count);assert.equal(p.count,d.features.length);
 for(const [,id,link,name,ap,an,hp,hn] of rows){
  const f=d.features.find(f=>f.properties.source_id===id);assert(f);assert.equal(name,esc(f.properties.nom));assert.equal(link,'/cim-data/explorateur.html?territoire='+p.code+'&amp;municipal='+id);const a=m.value(f,'Appartement','2026_S1'),h=m.value(f,'Maison','2026_S1');for(const [actual,expected] of [[ap,price(a)],[an,fmt(a.n)],[hp,price(h)],[hn,fmt(h.n)]])assert.equal(norm(actual),norm(expected),file+' '+id);count++;
 }
 const vals=d.features.map(f=>m.value(f,'Appartement','2026_S1').mediane).filter(x=>x!==null);assert(norm(block).includes(norm(fmt(Math.min(...vals))))&&norm(block).includes(norm(fmt(Math.max(...vals)))));assert(block.includes(p.license)&&block.includes('2026')&&block.includes('moins de 30 ventes'));
 if(p.license==='ODbL 1.0'){assert(block.includes('decoupages-municipaux-odbl/'+city+'-prix.json'));assert(block.includes('decoupages-municipaux-odbl/'+city+'-contours.geojson'));}
}
assert.equal(count,76);console.log('PASS 7 marchés : 76 lignes municipales, 304 valeurs et liens exacts, inversion des pages et licences vérifiées');
