/* CIM Data — module indépendant, histoires d'Eyragues, v1. Aucun GPS, caméra ni réseau vocal. */
(function(){
'use strict';
var panel=document.getElementById('villageStories');
if(!panel)return;
var body=document.getElementById('villageStoriesBody');
var status=document.getElementById('villageStoriesStatus');
var loaded=false,loading=false,utterance=null,active=null,recorded=null,generation=0;
function node(tag,text,cls){var el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el;}
function clean(el){while(el.firstChild)el.removeChild(el.firstChild);}
function sourceLink(id,urls){var a=node('a',id+' · '+new URL(urls[id]).hostname,'vs-source');a.href=urls[id];a.target='_blank';a.rel='noopener noreferrer';return a;}
function isSource(url){try{return typeof url==='string'&&new URL(url).protocol==='https:';}catch(e){return false;}}
function valid(d){if(!d||d.schema!=='cim-eyragues-editorial-1'||d.commune!=='13036'||!Array.isArray(d.capsules)||d.capsules.length!==13||!d.sources||!d.portrait||!Array.isArray(d.events))return false;
 var ids={};for(var i=0;i<d.capsules.length;i++){var c=d.capsules[i];if(!c||typeof c.id!=='string'||ids[c.id]||!c.title||!c.audio||!c.detail||c.pin!==null||c.ar_allowed!==false||!Array.isArray(c.source_ids)||!c.source_ids.length||c.source_ids.some(function(s){return !isSource(d.sources[s]);}))return false;ids[c.id]=true;}
 return ['EAU01','EAU02','EAU03','EAU04','EAU05','EAU06','TRAD01','TRAD02','TRAD03','TRAD04','TRAD05','TRAD06','REM01'].every(function(id){return ids[id];})&&isSource(d.sources[d.portrait.source])&&d.events.every(function(e){return e&&e.pin===null&&e.auto_repeat===false&&isSource(d.sources[e.source])&&Number.isFinite(Date.parse(e.end))&&Number.isFinite(Date.parse(e.start))&&Date.parse(e.start)<Date.parse(e.end);});}
function voice(){try{var s=window.speechSynthesis;if(!s||typeof window.SpeechSynthesisUtterance!=='function')return null;var vs=Array.prototype.slice.call(s.getVoices()).filter(function(v){return v&&v.localService===true&&/^fr(?:-|_|$)/i.test(String(v.lang||''));});var select=document.getElementById('voiceChoice');var choice=select&&select.value;return vs.filter(function(v){return String(v.voiceURI||v.name||v.lang||'')===choice;})[0]||vs.sort(function(a,b){return Number(/^fr[-_]FR$/i.test(b.lang))-Number(/^fr[-_]FR$/i.test(a.lang))||Number(/premium|enhanced|naturel|amélior/i.test(b.name))-Number(/premium|enhanced|naturel|amélior/i.test(a.name));})[0]||null;}catch(e){return null;}}
function stop(msg){++generation;var own=utterance;utterance=null;if(recorded){recorded.stop();recorded=null;}if(active){active.textContent='▶ Écouter';active.setAttribute('aria-pressed','false');active=null;}if(own){try{window.speechSynthesis.cancel();}catch(e){}}if(window.CIMEyraguesAudio)window.CIMEyraguesAudio.release('stories');if(msg)status.textContent=msg;}
function speak(btn,txt,id){
 if(active===btn){stop('Lecture arrêtée.');return;}
 if(active)stop('');
 var api=window.CIMEyraguesAudio,choice=document.getElementById('voiceChoice'),mine=++generation;
 function activate(){active=btn;btn.textContent='■ Arrêter';btn.setAttribute('aria-pressed','true');}
 function done(){if(mine!==generation)return;stop('Lecture terminée.');}
 function system(){if(mine!==generation)return;var v=voice();if(!v){stop('Aucune voix française locale disponible sur cet appareil. Tu peux toujours lire.');return;}
 try{var u=new window.SpeechSynthesisUtterance(txt);u.voice=v;u.lang=v.lang;u.rate=.90;u.onend=done;u.onerror=function(){if(mine===generation)stop('Lecture interrompue ; le texte reste disponible.');};utterance=u;activate();status.textContent='Lecture avec une voix locale.';window.speechSynthesis.speak(u);}catch(e){stop('Lecture indisponible sur cet appareil.');}}
 if(api)api.claim('stories',function(){stop('');});else{var old=document.querySelector('[data-cim-audio][aria-pressed="true"],#voicePreview[aria-pressed="true"]');if(old&&!old.disabled)old.click();}
 if(api&&(!choice||choice.value==='cim-a')&&api.file(id,txt)){recorded=api.start(id,txt,done,function(){if(mine!==generation)return;recorded=null;system();});if(recorded){activate();status.textContent='Lecture avec la voix CIM Data.';recorded.play();return;}}
 system();
}
document.addEventListener('click',function(e){if(!active)return;var t=e.target;if(t&&t.closest&&t.closest('[data-cim-audio],#voicePreview'))stop('');},true);
document.addEventListener('change',function(e){if(active&&e.target&&e.target.id==='voiceChoice')stop('');},true);
window.addEventListener('pagehide',function(){stop('');});document.addEventListener('visibilitychange',function(){if(document.hidden)stop('');});
function sourceList(ids,urls){var d=node('details',null,'vs-links');d.appendChild(node('summary','Sources et précisions'));ids.forEach(function(id){d.appendChild(sourceLink(id,urls));});return d;}
function capsule(c,urls){var d=node('details',null,'vs-story');d.appendChild(node('summary',c.title));var inner=node('div',null,'vs-story-body');inner.appendChild(node('p',c.audio));var b=node('button','▶ Écouter','vs-listen');b.type='button';b.setAttribute('aria-pressed','false');b.addEventListener('click',function(){speak(b,c.audio,c.id);});inner.appendChild(b);
 var sub=node('details',null,'vs-depth');sub.appendChild(node('summary','Approfondir'));sub.appendChild(node('p',c.detail));sub.appendChild(sourceList(c.source_ids,urls));inner.appendChild(sub);d.appendChild(inner);d.addEventListener('toggle',function(){if(!d.open&&active===b)stop('');});return d;}
function group(title,items,urls){var sec=node('section',null,'vs-group');sec.appendChild(node('h3',title));items.forEach(function(c){sec.appendChild(capsule(c,urls));});return sec;}
function portrait(p,urls){var d=node('details',null,'vs-portrait');d.appendChild(node('summary','Économie et population'));var ul=node('ul');[['Habitants (2023)',p.population_2023],['Emplois dans la commune (2023)',p.jobs_at_workplace_2023],['Niveau de vie médian (2023)',p.median_living_standard_eur_2023+' € / an'],['Établissements employeurs (fin 2024)',p.employer_establishments_end_2024]].forEach(function(a){var li=node('li',a[0]+' : '+a[1]);ul.appendChild(li);});d.appendChild(ul);
 var h=node('p','Répartition des établissements employeurs, fin 2024 :','vs-muted');d.appendChild(h);var sectors=p.employer_sector_pct_2024||{};var ul2=node('ul');[['Agriculture, sylviculture et pêche','agriculture_forestry_fishing'],['Commerce, transports et services divers','trade_transport_services'],['Construction','construction'],['Industrie','industry'],['Administration, enseignement, santé et action sociale','public_education_health_social']].forEach(function(a){ul2.appendChild(node('li',a[0]+' : '+sectors[a[1]]+' %'));});d.appendChild(ul2);d.appendChild(node('p','Ces parts concernent les établissements, pas les habitants.','vs-muted'));d.appendChild(sourceList([p.source],urls));return d;}
function events(es,urls){var shown=es.filter(function(e){return Date.now()<Date.parse(e.end);});if(!shown.length)return null;var sec=node('section',null,'vs-event');sec.appendChild(node('h3','À venir · calendrier distinct'));shown.forEach(function(e){var item=node('article');item.appendChild(node('strong',e.title));var fmt=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'});item.appendChild(node('p',fmt.format(new Date(e.start))+' – '+fmt.format(new Date(e.end))));item.appendChild(node('p',e.description));item.appendChild(node('p','Annonce consultée le '+e.last_checked+' ; à vérifier avant déplacement.','vs-muted'));var l=sourceLink(e.source,urls);l.textContent='Vérifier l’agenda officiel ↗';item.appendChild(l);sec.appendChild(item);});return sec;}
function render(d){clean(body);body.appendChild(node('p','Découvre le village au-delà de ses repères sur la carte. Ces récits ne désignent pas des points de réalité augmentée.','vs-intro'));
 body.appendChild(group('L’eau et la vie rurale',d.capsules.filter(function(c){return c.id.indexOf('EAU')===0;}),d.sources));body.appendChild(group('Traditions vivantes et culture',d.capsules.filter(function(c){return c.id.indexOf('TRAD')===0;}),d.sources));body.appendChild(group('L’histoire des remparts',d.capsules.filter(function(c){return c.id==='REM01';}),d.sources));body.appendChild(portrait(d.portrait,d.sources));var e=events(d.events,d.sources);if(e)body.appendChild(e);status.textContent='';loaded=true;}
function load(){if(loaded||loading)return;loading=true;status.textContent='Chargement des histoires…';fetch('decouverte/eyragues-editorial-candidat.json',{credentials:'same-origin'}).then(function(r){if(!r.ok)throw Error('HTTP '+r.status);return r.json();}).then(function(d){if(!valid(d))throw Error('Données non valides');render(d);}).catch(function(){clean(body);status.textContent='Histoires indisponibles pour le moment.';var b=node('button','Réessayer');b.type='button';b.onclick=load;body.appendChild(b);}).then(function(){loading=false;});}
panel.addEventListener('toggle',function(){if(panel.open)load();else stop('');});
if(panel.open)load();
})();

