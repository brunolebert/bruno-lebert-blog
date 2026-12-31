'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const base=process.env.CIM_BASE||'http://127.0.0.1:8765';
async function run(){
 const browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});const p=await browser.newPage({viewport:{width:1366,height:900}});const errors=[],requests=[];p.on('pageerror',e=>errors.push(String(e)));p.on('request',r=>{if(r.url().includes('data.geopf.fr/geocodage/search?'))requests.push(r.url());});
 try{
  await p.goto(base+'/cim-data/explorateur.html',{waitUntil:'domcontentloaded',timeout:45000});
  const input=p.getByRole('textbox',{name:'Rechercher une ville, quartier ou adresse'});await input.fill('3 rue des Halles 44190 Clisson');
  const button=p.getByRole('button',{name:/Rechercher dans toute la France \(IGN\)/});await button.waitFor({state:'visible',timeout:30000});assert.equal(requests.length,0);await button.click();
  // Absolutely no route mocks: official BAN response and static distributed BPE/ARCEP files.
  const candidate=p.getByRole('button',{name:/3 Rue des Halles 44190 Clisson/i});await candidate.waitFor({state:'visible',timeout:30000});assert.equal(requests.length,1);await candidate.click();
  await p.getByRole('heading',{name:/3 Rue des Halles, 44190 Clisson/i}).waitFor();await p.getByText('Informations sur le bien',{exact:true}).waitFor();
  const fibre=p.locator('[data-cim-fibre-commune]');await fibre.getByText('Internet dans la commune (repère ARCEP)',{exact:true}).click();await p.waitForFunction(()=>document.querySelector('[data-cim-fibre-commune]')?.dataset.state==='ready',{},{timeout:20000});const fibres=await fibre.innerText();assert(fibres.includes('Clisson')&&fibres.includes('ne confirment ni l’éligibilité de cette adresse'));if(fibres.includes('30/09/2026'))assert(fibres.includes('97,2')&&fibres.replace(/\s/g,'').includes('4655/4791locaux'));
  await fibre.getByText('Internet dans la commune (repère ARCEP)',{exact:true}).click();const near=p.locator('[data-cim-proximite]');await near.getByText('Équipements à proximité',{exact:true}).click();await p.waitForFunction(()=>document.querySelector('[data-cim-proximite]')?.dataset.state==='ready',{},{timeout:30000});const nt=await near.innerText();assert(nt.includes('Boulangerie')&&nt.includes('Pharmacie')&&nt.includes('Gare ferroviaire'));
  if(nt.includes('décembre 2026')){const dist=async label=>near.locator('dl div').filter({has:p.getByText(label,{exact:true})}).locator('[data-metres]').getAttribute('data-metres');assert.equal(await dist('Boulangerie'),'67');assert.equal(await dist('Pharmacie'),'8');assert.equal(await dist('Gare ferroviaire'),'385');}
  await near.getByText('Équipements à proximité',{exact:true}).click();await p.getByRole('button',{name:/Couches ▾/}).click();const social=p.locator('input[data-cim-category="socialbat"]');await social.check();await p.waitForFunction(()=>document.querySelectorAll('path.cim-social-building').length>0,{},{timeout:30000});await p.waitForFunction(()=>document.querySelector('#cimPublicLayers [role=status]')?.textContent.includes('bâtis repérés en 2026'),{},{timeout:20000});console.log('PASS bâti social national réel Clisson · '+await p.locator('#cimPublicLayers [role=status]').innerText());await social.uncheck();
  assert.equal(errors.length,0,errors.join('\n'));console.log('PASS adresse nationale réelle Clisson, IGN non simulé');console.log(fibres);console.log(nt);
 }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
