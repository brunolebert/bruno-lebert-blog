(()=>{'use strict';
// A touch tap selects the contour visible at contact. Do not select on a drag,
// pinch, long press, cancellation, or compatibility click following the tap.
function tracker({maxMove=8,maxTime=650}={}){
 const active=new Set();let hit=null,last=null;
 const valid=(x,y,time)=>[x,y,time].every(Number.isFinite);
 function start(id,x,y,time,parcel){active.add(id);if(active.size!==1||!parcel||!valid(x,y,time)){hit=null;return;}hit={id,x,y,time,parcel};}
 function move(id,x,y){if(hit?.id===id&&(!Number.isFinite(x)||!Number.isFinite(y)||Math.hypot(x-hit.x,y-hit.y)>maxMove))hit=null;}
 function end(id,x,y,time){const h=hit;active.delete(id);if(h?.id===id)hit=null;else return null;if(active.size||!valid(x,y,time)||time<h.time||time-h.time>maxTime||Math.hypot(x-h.x,y-h.y)>maxMove)return null;return h.parcel;}
 function cancel(id){active.delete(id);if(hit?.id===id||active.size)hit=null;}
 function selected(parcel,time){last={idu:parcel.idu,time};}
 function duplicate(id,time,sourceTouch=false){return !!(last&&time>=last.time&&time-last.time<=700&&(sourceTouch||id===last.idu));}
 return {start,move,end,cancel,selected,duplicate};
}
if(typeof module!=='undefined'&&module.exports){module.exports={tracker};return;}
function install(container,{lookup,select,zoom}){
 if(!container||typeof lookup!=='function'||typeof select!=='function'||typeof zoom!=='function')return null;
 const t=tracker(),clock=()=>performance.now();
 function find(target){const path=target instanceof Element?target.closest('path[data-cim-idu]'):null;return path&&container.contains(path)?lookup(path.dataset.cimIdu):null;}
 function complete(parcel){if(parcel&&zoom()>=16){t.selected(parcel,clock());select(parcel);}}
 const opts={capture:true,passive:true};
 if('PointerEvent' in window){
  window.addEventListener('pointerdown',e=>{if(e.pointerType==='touch')t.start(e.pointerId,e.clientX,e.clientY,clock(),find(e.target));},opts);
  window.addEventListener('pointermove',e=>{if(e.pointerType==='touch')t.move(e.pointerId,e.clientX,e.clientY);},opts);
  window.addEventListener('pointerup',e=>{if(e.pointerType==='touch')complete(t.end(e.pointerId,e.clientX,e.clientY,clock()));},opts);
  window.addEventListener('pointercancel',e=>{if(e.pointerType==='touch')t.cancel(e.pointerId);},opts);
 }else{
  window.addEventListener('touchstart',e=>{for(const a of e.changedTouches)t.start(a.identifier,a.clientX,a.clientY,clock(),find(a.target));},opts);
  window.addEventListener('touchmove',e=>{for(const a of e.changedTouches)t.move(a.identifier,a.clientX,a.clientY);},opts);
  window.addEventListener('touchend',e=>{for(const a of e.changedTouches)complete(t.end(a.identifier,a.clientX,a.clientY,clock()));},opts);
  window.addEventListener('touchcancel',e=>{for(const a of e.changedTouches)t.cancel(a.identifier);},opts);
 }
 return {duplicate:(id,e)=>t.duplicate(id,clock(),e?.pointerType==='touch'||e?.sourceCapabilities?.firesTouchEvents===true)};
}
window.CIMParcelTouch={install};
})();
