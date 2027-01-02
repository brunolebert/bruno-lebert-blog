'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict'),vm=require('node:vm');
const root=path.resolve(__dirname,'../..'),dir=path.join(root,'decouverte/audio/eyragues'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const rows=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'))),src=fs.readFileSync(path.join(root,'decouverte/eyragues-audio.js'),'utf8'),guide=JSON.parse(fs.readFileSync(path.join(root,'decouverte/eyragues.json'))),stories=JSON.parse(fs.readFileSync(path.join(root,'decouverte/eyragues-editorial-candidat.json'))),expected=new Map([...guide.places.map(p=>[p.id,p.name+'. '+p.story+' À observer : '+p.observe]),...stories.capsules.map(c=>[c.id,c.audio])]);assert.equal(expected.size,20);assert.equal(rows.length,20);
let n=0, audios=[],hidden=null,pagehide=null;
class FakeAudio{constructor(){this.src='';this.plays=0;this.pauses=0;audios.push(this);}play(){this.plays++;return Promise.resolve();}pause(){this.pauses++;}removeAttribute(k){assert.equal(k,'src');this.src='';}load(){}}
const win={Audio:FakeAudio,document:{hidden:false,addEventListener:(k,fn)=>{if(k==='visibilitychange')hidden=fn;}},addEventListener:(k,fn)=>{if(k==='pagehide')pagehide=fn;}};
vm.runInNewContext(src,{window:win});const api=win.CIMEyraguesAudio;
for(const r of rows){assert.equal(r.transcript,expected.get(r.id));assert.equal(sha(Buffer.from(r.transcript)),r.text_sha256);const b=fs.readFileSync(path.join(dir,r.file));assert.equal(sha(b),r.sha256);assert.equal(b.length,r.bytes);assert.equal(r.file,r.id+'.mp3');assert(r.duration_s>=5&&r.duration_s<=60);assert(r.lufs>=-24&&r.lufs<=-14&&r.peak_dbtp<0);assert.equal(api.file(r.id,r.transcript),'decouverte/audio/eyragues/'+r.file);assert.equal(api.file(r.id,r.transcript+'!'),null);n+=9;}
assert.equal(new Set(rows.map(r=>r.id)).size,20);assert.equal(api.file('__proto__',''),null);assert.equal(api.file('unlisted',''),null);assert.equal(audios.length,0);
const first=rows[0];let done=0,fail=0,stop=0;
let player=api.start(first.id,first.transcript,()=>done++,()=>fail++);assert.equal(audios.length,1);const a=audios[0];assert.equal(a.src,'');assert.equal(a.plays,0);player.play();assert.equal(a.src,'decouverte/audio/eyragues/'+first.file);assert.equal(a.plays,1);const end=a.onended;end();end();assert.equal(done,1);assert.equal(a.src,'');assert.equal(a.pauses,1);
player=api.start(first.id,first.transcript,()=>done++,()=>fail++);player.play();const error=audios[1].onerror;error();error();assert.equal(fail,1);
player=api.start(first.id,first.transcript,()=>done++,()=>fail++);player.play();const obsolete=audios[2].onended;player.stop();obsolete();assert.equal(done,1);assert.equal(audios[2].src,'');
assert.equal(api.start(first.id,first.transcript+'…',()=>{},()=>{}),null);
api.claim('guide',()=>stop++);api.claim('stories',()=>stop++);assert.equal(stop,1);api.release('guide');win.document.hidden=true;hidden();assert.equal(stop,2);pagehide();assert.equal(stop,2);
api.claim('guide',()=>stop++);api.release('guide');pagehide();assert.equal(stop,2);
assert.equal(rows.reduce((acc,r)=>acc+r.bytes,0),3549693);
console.log('PASS '+n+' checks of 20 exact narrations, SHA/text/bytes, no obsolete audio, user-start only, media error/end/stop, shared ownership and visibility; simulated DOM only.');
