/* Simulation illustrative des ombres de prismes bâtis sur plan horizontal. IGN heights + NOAA sun. */
(()=>{
'use strict';
const R=Math.PI/180,EARTH=6371000,MAX_VERTICES=80000,MAX_WORK=3000000,STEP=6,HALF=180;
function toLocal(lat,lon,c){return [(c[0]-lon)*R*EARTH*Math.cos(lat*R),(c[1]-lat)*R*EARTH];}
function toLL(lat,lon,p){return [lon+p[0]/(EARTH*R*Math.cos(lat*R)),lat+p[1]/(EARTH*R)];}
function prepare(fc,lat,lon){
 if(!fc||!Array.isArray(fc.features)||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>72||fc.features.length>1000)return {valid:false,reason:'invalid'};
 const shapes=[];let unknown=0,vertices=0,skipped=0;
 for(const f of fc.features){
  const h=f.properties?.height;if(!f.properties?.known||!Number.isFinite(h)||h<=0||h>500){unknown++;continue;}
  const ps=f.geometry?.type==='Polygon'?[f.geometry.coordinates]:f.geometry?.type==='MultiPolygon'?f.geometry.coordinates:null;
  if(!Array.isArray(ps)){skipped++;continue;}
  for(const p of ps){
   if(!Array.isArray(p)||!p.length){skipped++;continue;}
   const rings=[];let valid=true;
   for(const r of p){if(!Array.isArray(r)||r.length<4||r.some(c=>!Array.isArray(c)||!Number.isFinite(c[0])||!Number.isFinite(c[1]))){valid=false;break;}vertices+=r.length;if(vertices>MAX_VERTICES)return {valid:false,reason:'complexity'};rings.push(r.map(c=>toLocal(lat,lon,c)));}
   if(!valid){skipped++;continue;}
   let bounds=[Infinity,Infinity,-Infinity,-Infinity];
   for(const r of rings)for(const v of r){bounds[0]=Math.min(bounds[0],v[0]);bounds[1]=Math.min(bounds[1],v[1]);bounds[2]=Math.max(bounds[2],v[0]);bounds[3]=Math.max(bounds[3],v[1]);}
   shapes.push({rings,h,bounds});
  }
 }
 return {valid:true,shapes,unknown,skipped,vertices,lat,lon};
}
function inRing(x,y,r){let yes=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])yes=!yes;}return yes;}
function inPolygon(x,y,rings){return inRing(x,y,rings[0])&&!rings.slice(1).some(r=>inRing(x,y,r));}
function cross(a,b,c){return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);}
function intersects(a,b,c,d){const min=(i)=>Math.min(a[i],b[i]),max=(i)=>Math.max(a[i],b[i]);if(max(0)<Math.min(c[0],d[0])||min(0)>Math.max(c[0],d[0])||max(1)<Math.min(c[1],d[1])||min(1)>Math.max(c[1],d[1]))return false;const eps=1e-8,sgn=x=>x>eps?1:x< -eps?-1:0;return sgn(cross(a,b,c))*sgn(cross(a,b,d))<=0&&sgn(cross(c,d,a))*sgn(cross(c,d,b))<=0;}
function rayIntersects(p,end,rings){if(inPolygon(p[0],p[1],rings)||inPolygon(end[0],end[1],rings))return true;for(const ring of rings)for(let i=1;i<ring.length;i++)if(intersects(p,end,ring[i-1],ring[i]))return true;return false;}
function empty(state,reason){return {state,reason,rects:[],cells:0,step:STEP};}
function calculate(prepared,sun){
 if(!prepared?.valid)return empty('unavailable',prepared?.reason||'invalid');
 if(!sun||!Number.isFinite(sun.altitude)||!Number.isFinite(sun.azimuth))return empty('unavailable','missing-sun');
 if(sun.altitude<=0)return empty('night','below-horizon');
 if(sun.altitude<7)return empty('low','long-shadows');
 if(!prepared.shapes.length)return empty('unavailable','no-known-heights');
 const n=2*HALF/STEP,masks=new Uint8Array(n*n),occupied=new Uint8Array(n*n);
 const dx=Math.sin(sun.azimuth*R),dy=Math.cos(sun.azimuth*R),slope=Math.tan(sun.altitude*R);
 if(!Number.isFinite(slope)||slope<=0)return empty('unavailable','invalid-sun');
 let work=0;
 const index=v=>Math.max(0,Math.min(n-1,Math.floor((v+HALF)/STEP)));
 // Mark each cell centre covered by the extruded building's footprint swept in the opposite solar direction.
 for(const b of prepared.shapes){
  const [w,s,e,q]=b.bounds,L=b.h/slope,ax=-dx*L,ay=-dy*L;
  const minx=Math.min(w,w+ax),maxx=Math.max(e,e+ax),miny=Math.min(s,s+ay),maxy=Math.max(q,q+ay);
  if(minx>HALF||maxx< -HALF||miny>HALF||maxy< -HALF)continue;
  const ix0=index(minx),ix1=index(maxx),iy0=index(miny),iy1=index(maxy),complex=b.rings.reduce((a,r)=>a+r.length,0);
  for(let iy=iy0;iy<=iy1;iy++)for(let ix=ix0;ix<=ix1;ix++){
   const j=iy*n+ix,x=-HALF+(ix+.5)*STEP,y=-HALF+(iy+.5)*STEP;
   if(x<minx||x>maxx||y<miny||y>maxy)continue;
   if(!occupied[j]&&x>=w&&x<=e&&y>=s&&y<=q){work+=complex;if(work>MAX_WORK)return empty('unavailable','complexity');if(inPolygon(x,y,b.rings)){occupied[j]=1;masks[j]=0;continue;}}
   if(occupied[j]||masks[j])continue;
   work+=complex;if(work>MAX_WORK)return empty('unavailable','complexity');
   if(rayIntersects([x,y],[x+dx*L,y+dy*L],b.rings))masks[j]=1;
  }
 }
 const rects=[];let cells=0;
 for(let iy=0;iy<n;iy++){let start=-1;for(let ix=0;ix<=n;ix++){const on=ix<n&&masks[iy*n+ix]&&!occupied[iy*n+ix];if(on){cells++;if(start<0)start=ix;}else if(start>=0){rects.push([-HALF+start*STEP,-HALF+iy*STEP,-HALF+ix*STEP,-HALF+(iy+1)*STEP]);start=-1;}}}
 return {state:'ready',rects,cells,step:STEP,unknown:prepared.unknown,skipped:prepared.skipped,work};
}
function geojson(result,lat,lon){return {type:'FeatureCollection',features:(result?.rects||[]).map(([w,s,e,n])=>({type:'Feature',properties:{},geometry:{type:'Polygon',coordinates:[[[w,s],[e,s],[e,n],[w,n],[w,s]].map(p=>toLL(lat,lon,p))]}}))};}
if(typeof module!=='undefined'&&module.exports){module.exports={prepare,calculate,geojson,inRing,inPolygon,rayIntersects,toLocal,toLL};return;}
window.CIMOmbresPlan={prepare,calculate,geojson};
})();
