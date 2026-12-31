const {chromium}=require('playwright');
const fs=require('node:fs/promises');
const assert=require('node:assert/strict');
const out=process.env.CIM_VIDEO_DIR||'video';
(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CIM_QA_BROWSER==='chrome'?{channel:'chrome'}:{}),args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
  const ctx=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1,locale:'fr-FR',timezoneId:'Europe/Paris',recordVideo:{dir:out,size:{width:1280,height:720}}});
  const p=await ctx.newPage(); const video=p.video();
  async function caption(s){await p.evaluate(s=>{let e=document.getElementById('cim-video-caption');if(!e){e=document.createElement('div');e.id='cim-video-caption';e.style.cssText='position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483647;pointer-events:none;background:rgba(15,35,51,.93);color:white;border-radius:12px;padding:12px 20px;font:600 19px/1.35 system-ui;max-width:85%;text-align:center;box-shadow:0 2px 10px #0005';document.body.append(e)}const parent=document.querySelector('dialog[open]')||document.body;if(e.parentElement!==parent)parent.append(e);e.textContent=s},s)}
  async function step(text,ms=3500){await caption(text);await p.waitForTimeout(ms);console.log('PASS',text)}
  try{
    await p.goto((process.env.CIM_BASE||'http://127.0.0.1:8765')+'/cim-data/explorateur.html',{waitUntil:'domcontentloaded'});
    await p.getByText('France · repère national',{exact:false}).first().waitFor({state:'visible',timeout:45000});
    await step('Découvrez CIM Data : une carte, des réponses immobilières.');
    await p.getByRole('button',{name:'Guide & FAQ'}).click();const guide=p.locator('#cimGuideDialog');
    await guide.getByRole('heading',{name:'Que puis-je faire avec CIM Data ?'}).waitFor();
    await guide.getByRole('button',{name:'Conseiller immobilier',exact:true}).click();
    await step('Le guide vous aide à trouver les outils adaptés à votre métier.');
    await guide.getByRole('button',{name:'Architecte',exact:true}).click();
    await guide.getByText('Comment simuler le soleil ?', {exact:true}).click();
    await step('Les questions fréquentes expliquent les fonctions et leurs limites.');
    await guide.getByRole('button',{name:'Essayer une recherche'}).click();
    const search=p.getByRole('textbox',{name:'Rechercher une ville, quartier ou adresse'});
    await search.fill('46 avenue Etienne Billières Toulouse');
    const address=p.getByRole('button',{name:/46 Avenue Etienne Billières, 31300 Toulouse/i});
    await address.waitFor({timeout:30000});await step('Cherchez une ville, un quartier ou une adresse précise.',2000);await address.click();
    await p.locator('[data-cim-priority-market]').getByRole('heading',{name:/Prix des ventes réalisées/}).waitFor({timeout:45000});
    await step('Consultez les prix et les ventes disponibles, puis les données du dossier.',3500);
    await p.getByRole('button',{name:/Couches ▾/}).click();
    const menu=p.locator('#cimLayersMenu'),more=menu.locator('#cimLayersMore');await more.waitFor({timeout:10000});
    assert(await menu.evaluate(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.left>=0&&r.bottom<=innerHeight+1&&r.right<=innerWidth+1&&e.scrollHeight>e.clientHeight;}));
    await step('Ouvrez les couches. Le menu reste à l’intérieur de l’écran.',3000);
    await more.click();assert(await menu.evaluate(e=>e.scrollTop>0));
    await step('Voir les autres couches : découvrez les services, risques et équipements.',3500);
    await menu.getByRole('button',{name:'Fermer les couches'}).click();await step('Fermez le panneau pour retrouver toute la carte.',2400);
    await p.getByRole('button',{name:/Couches ▾/}).click();await p.locator('#cimSunEnabled').check();
    const sun=p.locator('#cimSolar3DDialog');await sun.waitFor({timeout:25000});
    await p.locator('input[aria-label="Date solaire 3D"]').fill('2026-06-21');await p.locator('input[aria-label="Heure solaire 3D"]').fill('720');
    await sun.getByRole('button',{name:'Avancer de 30 minutes',exact:true}).click();
    assert.equal(await sun.getByRole('slider',{name:'Heure solaire 3D'}).inputValue(),'750');await p.locator('#cimSolar3DMap canvas').waitFor({state:'visible',timeout:25000});
    await step('Explorez le parcours solaire, à la date et à l’heure de votre choix. Simulation indicative.',5500);
    await fs.writeFile(out+'/proof.json',JSON.stringify({result:'PASS',source:'interface réelle, données réelles disponibles, aucun mock',address:'46 avenue Etienne Billières Toulouse',date:'2026-06-21',minutes:750,menu:'contenu dans le viewport, défilement et fermeture vérifiés',revision:process.env.GITHUB_SHA||null},null,2));
  } finally {await ctx.close();await browser.close();}
  const path=await video.path();await fs.rename(path,out+'/guide-cim-data.webm');
})().catch(e=>{console.error(e);process.exit(1)});
