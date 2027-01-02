'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');
const relativeSource=path.resolve(__dirname,'../../cim-comparables-proximite.js');
const source=fs.readFileSync(process.env.CIM_COMPARE_JS||relativeSource,'utf8');
const binary=process.env.CIM_CHROMIUM||undefined;
const base='https://cim-qa-private.invalid/cim-data/';
const records=[
 [5000,63,'a','2026-03-11','Vente'],[75000,52,'b','2026-05-12','Vente'],
 [230000,119,'c','2025-07-29','Vente'],[300000,119,'c','2026-02-04','Vente'],
 [241200,70,'d','2025-09-26','Vente'],[130000,35,'e','2026-01-16','Vente'],
 [311500,76,'a','2026-04-28','Vente'],[379030,83,'f','2025-10-17','Vente']
];
const staticDates=['2025-01-01','2025-12-31','2024-12-31','2023-01-01','2021-01-01','2025-06-30','2024-07-01','2025-12-31'];
const staticRows=records.map(([value,surface,parcel],i)=>[5,43,staticDates[i],String(i+1),'Rue témoin','Appartement',surface,value,value/surface,parcel]);
const index={territories:{13205:{file:'13205.json',count:staticRows.length,bbox:[4.9,42.9,5.1,43.1]}},gzip_files:[],coverage:{periode:'2021-2025'}};
const liveRows=records.map(([value,surface,parcel,date,nature],i)=>({id:'fixture-'+i,nature,date,value,surface,price:value/surface,parcelle:parcel,code:'13205',type:'Appartement',numero:String(i+1),voie:'Rue témoin',lon:5,lat:43,d:i,pieces:2}));
const shell=`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,follow"><style>body{margin:0} .left{width:min(360px,100%);box-sizing:border-box} .right{width:min(360px,100%)}</style></head>
<body><div class="left"></div><div class="right"><div class="right-head"><span class="eyebrow"></span></div><div id="detailTitle"></div><div id="detailSubtitle"></div><div id="detail"></div></div><span id="visibleCount"></span><input id="search"><input id="showSales" type="checkbox" checked>
<script>
const marker=()=>({addTo(){return this},on(){},bringToFront(){},getTooltip(){return false},bindTooltip(){},unbindTooltip(){}});
window.L={layerGroup:()=>({addTo(){return this},clearLayers(){}}),circle:marker,circleMarker:marker,marker,divIcon:()=>({})};
window.CIMMap={on(){},off(){},removeLayer(){},getZoom(){return 15},getBounds(){return{contains(){return true}}}};
window.CIMData={addresses:[{key:'one',longitude:5,latitude:43}]};window.CIMInitialAddressKey='one';
window.CIMDvfLive={unavailable:()=>false,nearby:async()=>({matches:${JSON.stringify(liveRows)},complete:!window.__partial,issues:window.__partial?['test partiel']:[]})};
</script><script src="cim-comparables-proximite.js?v=20270102-resilience1-relecture1"></script></body></html>`;
const norm=s=>s.replace(/\s/g,'');
const report=[];const pass=x=>{report.push(x);console.log('PASS',JSON.stringify(x));};
async function setup(browser,mobile,mode){
 const ctx=await browser.newContext(mobile?{viewport:{width:320,height:568},isMobile:true,hasTouch:true,deviceScaleFactor:2}:{viewport:{width:1366,height:900}});
 const p=await ctx.newPage(),logs=[],net=[];let indexCalls=0,shardCalls=0,repair=false,routeSeen,release,destinationSeen;
 const routeGate=new Promise(r=>routeSeen=r),hold=new Promise(r=>release=r),destinationGate=new Promise(r=>destinationSeen=r);
 p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')logs.push({type:m.type(),text:m.text(),url:m.location().url||''})});
 p.on('pageerror',e=>logs.push({type:'pageerror',text:e.message}));
 p.on('requestfailed',r=>net.push({url:r.url(),error:r.failure()?.errorText}));
 await p.route(base+'**',async r=>{
  const u=new URL(r.request().url()),path=u.pathname;
  if(path.endsWith('/explorateur.html'))return r.fulfill({contentType:'text/html',body:shell});
  if(path.endsWith('/cim-comparables-proximite.js'))return r.fulfill({contentType:'application/javascript',body:source});
  if(path.endsWith('/destination.html')){destinationSeen();return r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset=utf-8><title>Arrivée</title><p>Arrivée contrôlée</p>'});}
  if(path.endsWith('/index.json')){indexCalls++;if(mode==='index-fail'&&!repair)return r.fulfill({status:503,body:'panne injectée'});return r.fulfill({json:index});}
  if(path.endsWith('/13205.json')){
   shardCalls++;
   if(mode==='nav'){routeSeen();await hold;try{await r.abort('aborted')}catch{};return;}
   if(mode==='network-once'&&shardCalls===1)return r.abort('failed');
   if((mode==='once'&&shardCalls===1)||(mode==='persistent'&&!repair))return r.fulfill({status:503,body:'panne injectée'});
   return r.fulfill({json:{code:'13205',rows:staticRows}});
  }
  return r.fulfill({status:404,body:'unexpected '+path});
 });
 await p.goto(base+'explorateur.html',{waitUntil:'domcontentloaded'});
 const status=p.locator('#cimNearbyComparables [role=status]').first(),med=p.locator('#cimNearbyMedian');
 const good=()=>p.waitForFunction(()=>/^\d+ comparables ·/.test(document.querySelector('#cimNearbyComparables [role=status]')?.textContent||''));
 const bad=()=>status.getByText('Chargement impossible',{exact:false}).waitFor();
 const errors=()=>logs.filter(l=>l.type==='pageerror'||l.text.startsWith('Comparables géographiques'));
 return {ctx,p,logs,net,status,med,good,bad,errors,routeGate,release,destinationGate,repair:()=>repair=true,counts:()=>({indexCalls,shardCalls})};
}
async function verifyMarket(t){
 const {p,med}=t;await p.getByRole('button',{name:'Charger les comparables DVF en direct',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('#cimNearbyComparables [role=status]')?.textContent.includes('DVF qualifiées en direct'));
 const rows=p.locator('.cim-nearby-sale-list .cim-sale-card'),boxes=p.getByRole('checkbox',{name:/Retenir dans le calcul :/});
 assert.equal(await rows.count(),8);assert.equal(await boxes.count(),8);assert.equal(await p.getByText('Prix à vérifier · Prix inférieur',{exact:false}).count(),1);
 let value=norm(await med.innerText());assert(value.includes('2983€/m²')&&value.includes('2725€/m²'));
 await p.getByRole('checkbox',{name:/^Retenir dans le calcul : 1 Rue témoin/}).uncheck();
 value=norm(await med.innerText());assert(value.includes('3446€/m²')&&value.includes('3103€/m²')&&value.includes('7retenussur8'));
 await p.getByRole('checkbox',{name:/^Retenir dans le calcul : 2 Rue témoin/}).uncheck();
 value=norm(await med.innerText());assert(value.includes('3580€/m²')&&value.includes('3380€/m²')&&value.includes('6retenussur8'));
 assert.equal(await rows.count(),8);assert.equal(await p.evaluate(()=>window.CIMNearbyVisibleMatches),8);
 let label=boxes.first().locator('..'),rect=await label.boundingBox();assert(rect.height>=44&&rect.width<=await p.evaluate(()=>innerWidth));
 await p.getByRole('button',{name:'Tout retenir dans le calcul',exact:true}).click();assert.equal(await p.locator('.cim-comparable-review-card input:checked').count(),8);assert(norm(await med.innerText()).includes('2983€/m²'));
 for(let i=0;i<4;i++)await boxes.nth(i).uncheck();assert((await med.innerText()).includes('Données insuffisantes'));
 await p.getByRole('button',{name:'Tout retenir dans le calcul',exact:true}).click();
 await p.evaluate(()=>{window.__partial=true;});await p.getByRole('button',{name:'250 m',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('#cimNearbyComparables [role=status]')?.textContent.includes('recherche partielle'));
 assert((await med.innerText()).includes('Données insuffisantes'));assert((await med.innerText()).includes('repérage indisponible'));assert.equal(await rows.count(),8);
 assert.equal(t.errors().length,0);
 await p.evaluate(rows=>{window.__partial=false;window.CIMDvfLive.nearby=async()=>({matches:rows.map((r,i)=>({...r,nature:i===6?'Adjudication':i===7?"Vente en l'état futur d'achèvement":r.nature})),complete:true,issues:[]})},liveRows);
 await p.getByRole('button',{name:'500 m',exact:true}).click();await p.waitForFunction(()=>document.querySelector('#cimNearbyComparables [role=status]')?.textContent.includes('DVF qualifiées en direct'));
 assert.equal(await rows.count(),8);assert.equal(await p.getByText('Nature : Adjudication',{exact:true}).count(),1);assert.equal(await p.getByText("Nature : Vente en l'état futur d'achèvement",{exact:true}).count(),1);assert.equal(await p.locator('.cim-comparable-review-card input:checked').count(),8);assert.equal(t.errors().length,0);
}
(async()=>{
 const browser=await chromium.launch({executablePath:binary,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 try{
 for(const mobile of [false,true]){
  const modeName=mobile?'mobile 320x568':'desktop';
  let t=await setup(browser,mobile,'once');await t.good();assert.equal(t.counts().shardCalls,2);assert.equal(t.errors().length,0);
  // Hidden historical period is not a public live selector: explicitly exercise static date branch.
  await t.p.evaluate(()=>{const l=[...document.querySelectorAll('label')].find(x=>x.querySelector('span')?.textContent==='Période');const v=l.querySelector('select');v.value='1';v.dispatchEvent(new Event('change'))});
  await t.p.waitForFunction(()=>document.querySelector('#cimNearbyComparables [role=status]')?.textContent.startsWith('4 comparables ·'));
  await verifyMarket(t);pass({mode:modeName,test:'retry 503 + historique 2025 + market 8/7/6 + reset + partiel + nature',status:'PASS',logs:t.logs.length});await t.ctx.close();
  t=await setup(browser,mobile,'network-once');await t.good();assert.equal(t.counts().shardCalls,2);assert.equal(t.errors().length,0);assert(t.net.some(x=>x.url.endsWith('/13205.json')&&x.error));pass({mode:modeName,test:'réseau interrompu, retry et instrumentation requestfailed',status:'PASS',requestfailed:t.net});await t.ctx.close();
  t=await setup(browser,mobile,'persistent');await t.bad();assert.equal(t.counts().shardCalls,2);assert.equal(t.errors().length,1);assert((await t.status.innerText()).includes('HTTP 503'));assert.equal(await t.p.evaluate(()=>window.CIMNearbyVisibleMatches),0);assert(await t.p.getByRole('button',{name:'Charger les comparables DVF en direct',exact:true}).isEnabled());t.repair();await t.p.getByRole('button',{name:'250 m',exact:true}).click();await t.good();assert.equal(t.counts().shardCalls,3);assert.equal(t.errors().length,1);pass({mode:modeName,test:'503 persistant visible + reprise',status:'PASS'});await t.ctx.close();
  t=await setup(browser,mobile,'index-fail');await t.bad();assert.equal(t.counts().indexCalls,2);assert.equal(t.errors().length,1);t.repair();await t.p.getByRole('button',{name:'250 m',exact:true}).click();await t.good();assert.equal(t.counts().indexCalls,3);assert.equal(t.errors().length,1);pass({mode:modeName,test:'index rejeté non empoisonné',status:'PASS'});await t.ctx.close();
  t=await setup(browser,mobile,'nav');await t.routeGate;const moving=t.p.goto(base+'destination.html',{waitUntil:'domcontentloaded'});await t.destinationGate;t.release();await moving;assert.equal(t.p.url(),base+'destination.html');await t.p.getByText('Arrivée contrôlée').waitFor({timeout:5000});await t.p.waitForTimeout(100);assert.equal(t.errors().length,0);pass({mode:modeName,test:'navigation précoce document réel',status:'PASS',requestfailed:t.net});await t.ctx.close();
 }
 console.log(JSON.stringify({browser:browser.version(),fixture:'DOM réel Chromium ; Leaflet et données/HTTP simulés, pas production',report},null,2));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
