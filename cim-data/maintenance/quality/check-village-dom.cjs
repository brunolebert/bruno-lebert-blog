const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const p=path.resolve(__dirname,'../../decouverte'),src=fs.readFileSync(path.join(p,'eyragues-histoires.js'),'utf8'),data=JSON.parse(fs.readFileSync(path.join(p,'eyragues-editorial-candidat.json'),'utf8'));
class E{constructor(tag){this.tagName=tag;this.children=[];this.handlers={};this.attributes={};this.open=false;this.textContent='';}appendChild(e){this.children.push(e);return e;}removeChild(e){this.children.splice(this.children.indexOf(e),1);}get firstChild(){return this.children[0];}setAttribute(k,v){this.attributes[k]=v;}addEventListener(k,f){(this.handlers[k]||(this.handlers[k]=[])).push(f);}fire(k){for(let f of this.handlers[k]||[])f({target:this});}click(){this.fire('click');if(this.onclick)this.onclick();}}
const descendants=e=>[e,...e.children.flatMap(descendants)];
const flush=()=>new Promise(r=>setImmediate(r));
function host(opts={}){
 const els={villageStories:new E('details'),villageStoriesBody:new E('div'),villageStoriesStatus:new E('p'),voiceChoice:new E('select')};let requests=0,speak=[],cancel=0,mode=opts.mode||'ok';
 const doc={getElementById:id=>els[id]||null,createElement:t=>new E(t),querySelector:()=>null,addEventListener:()=>{}};
 const synth={getVoices:()=>opts.remote?[{localService:false,lang:'fr-FR'}]:[{localService:false,lang:'fr-FR',voiceURI:'remote'},{localService:true,lang:'fr-FR',voiceURI:'local',name:'Locale'}],speak:u=>speak.push(u),cancel:()=>cancel++};
 const date=class extends Date{static now(){return Date.parse(opts.date||'2027-01-02T10:00:00+01:00');}};
 const win={speechSynthesis:synth,SpeechSynthesisUtterance:function(t){this.text=t;},addEventListener:()=>{}};
 vm.runInNewContext(src,{document:doc,window:win,Date:date,Intl,URL,Number,Array,String,fetch:()=>{requests++;return Promise.resolve({ok:mode!=='failure',status:503,json:()=>Promise.resolve(mode==='invalid'?{}:JSON.parse(JSON.stringify(data)))});}});
 return {els,open(){els.villageStories.open=true;els.villageStories.fire('toggle');},close(){els.villageStories.open=false;els.villageStories.fire('toggle');},count:()=>requests,all:()=>descendants(els.villageStoriesBody),speak,cancel:()=>cancel,mode:m=>mode=m};
}
(async()=>{
 let h=host();assert.equal(h.count(),0);h.open();await flush();assert.equal(h.count(),1);
 assert.equal(h.all().filter(x=>x.className==='vs-story').length,13);
 assert.equal(h.all().filter(x=>x.className==='vs-group').length,3);
 assert.equal(h.all().filter(x=>x.className==='vs-event').length,1);
 let button=h.all().find(x=>x.className==='vs-listen');button.click();assert.equal(h.speak[0].voice.voiceURI,'local');button.click();assert.equal(h.cancel(),1);
 h.close();h.open();await flush();assert.equal(h.count(),1);
 h=host({mode:'failure'});h.open();await flush();assert.match(h.els.villageStoriesStatus.textContent,/indisponibles/);h.mode('invalid');h.all().find(x=>x.textContent==='Réessayer').click();await flush();assert.match(h.els.villageStoriesStatus.textContent,/indisponibles/);h.mode('ok');h.all().find(x=>x.textContent==='Réessayer').click();await flush();assert.equal(h.all().filter(x=>x.className==='vs-story').length,13);
 h=host({date:'2027-01-16T00:00:00+01:00',remote:true});h.open();await flush();assert.equal(h.all().filter(x=>x.className==='vs-event').length,0);h.all().find(x=>x.className==='vs-listen').click();assert.equal(h.speak.length,0);assert.match(h.els.villageStoriesStatus.textContent,/Aucune voix/);
 assert.equal(data.capsules.length,13);assert.ok(data.capsules.every(c=>c.pin===null&&!c.ar_allowed&&c.source_ids.every(s=>data.sources[s].startsWith('https:'))));
 console.log('PASS isolated DOM simulation: lazy load, 13 stories, 3 groups, event expiry, source URLs, retry, malformed data, local voice and remote rejection, no pins. Real layout test not run.');
})().catch(e=>{console.error(e);process.exit(1)});


// Verify the new local audio hand-off uses each module's own stop control.
const scannerSource=fs.readFileSync(path.resolve(__dirname,'../../cim-plaque-scan.js'),'utf8'),handoff=scannerSource.match(/function stopOtherAudio\(\)\{[\s\S]*?\}\nfunction close\(/);
assert(handoff,'audio handoff function');let clicked=[];const mk=(tag,disabled=false,textContent='')=>({disabled,textContent,click:()=>clicked.push(tag)});const g=mk('guide'),s=mk('stories'),c=mk('culture',false,'■ Arrêter'),unrelated=mk('other',false,'Fermer ×');
const docMock={querySelector:q=>q.includes('data-cim-audio')?g:s,getElementById:()=>({querySelectorAll:()=>[unrelated,c]})};vm.runInNewContext(handoff[0].replace(/\nfunction close\($/,'\nstopOtherAudio();'),{document:docMock,Array});assert.deepEqual(clicked,['guide','stories','culture']);clicked=[];g.disabled=true;s.disabled=true;c.textContent='▶ Écouter';vm.runInNewContext(handoff[0].replace(/\nfunction close\($/,'\nstopOtherAudio();'),{document:docMock,Array});assert.deepEqual(clicked,[]);console.log('PASS audio handoff: only active CIM guide/story/culture controls, no unrelated click.');
