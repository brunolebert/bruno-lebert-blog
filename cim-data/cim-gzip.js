(()=>{
'use strict';
// A single lazy, integrity-pinned fallback for browsers without the native gzip API.
// Handles both raw gzip and transparently decoded HTTP responses.
let fallback=null;
const gzip=bytes=>bytes[0]===31&&bytes[1]===139;
function loader(){
 if(typeof window.fflate?.gunzipSync==='function'&&typeof window.fflate?.strFromU8==='function')return Promise.resolve(window.fflate);
 if(!fallback)fallback=new Promise((resolve,reject)=>{
  const s=document.createElement('script');s.src='vendor/fflate-0.8.2/fflate.min.js';s.async=true;s.integrity='sha384-DT0Ls0mO7JmjTnT+oBuMhEJzYJO1zUqzuuMXNdnOmOQRIpN2BgSjvBV/j50NngIT';
  s.onload=()=>typeof window.fflate?.gunzipSync==='function'&&typeof window.fflate?.strFromU8==='function'?resolve(window.fflate):reject(Error('Lecteur gzip incompatible'));
  s.onerror=()=>{s.remove();reject(Error('Lecteur gzip indisponible'));};document.head.append(s);
 }).catch(e=>{fallback=null;throw e;});
 return fallback;
}
async function json(bytes){
 if(!(bytes instanceof Uint8Array))throw Error('Données binaires invalides');
 if(!gzip(bytes)){if(typeof TextDecoder==='function')return JSON.parse(new TextDecoder().decode(bytes));return JSON.parse((await loader()).strFromU8(bytes));}
 if(typeof DecompressionStream==='function')try{return await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();}catch{}
 const f=await loader();return JSON.parse(f.strFromU8(f.gunzipSync(bytes)));
}
async function raw(bytes){if(!(bytes instanceof Uint8Array))throw Error('Données binaires invalides');if(!gzip(bytes))return bytes;if(typeof DecompressionStream==='function')try{return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());}catch{}return (await loader()).gunzipSync(bytes);}
window.CIMGzip={json,raw};
})();
