'use strict';
const assert=require('node:assert/strict'),a=require('../../cim-ombres-plan.js');const lat=43.6,lon=1.43;
const p=(rings,h=12,known=true)=>({type:'Feature',properties:{height:h,known},geometry:{type:'Polygon',coordinates:rings.map(r=>r.map(x=>a.toLL(lat,lon,x)))}});
const square=[[0,0],[12,0],[12,12],[0,12],[0,0]],prep=a.prepare({features:[p([square])]},lat,lon);
let r=a.calculate(prep,{azimuth:180,altitude:45});assert.equal(r.state,'ready');assert.equal(r.cells,4);assert(r.rects.every(x=>x[1]>=12));assert.equal(a.geojson(r,lat,lon).features.length,r.rects.length);
let q=a.calculate(prep,{azimuth:90,altitude:45});assert.equal(q.cells,4);assert(q.rects.every(x=>x[2]<=0));assert(a.calculate(prep,{azimuth:180,altitude:22}).cells>r.cells);
assert.equal(a.calculate(prep,{azimuth:180,altitude:-1}).state,'night');assert.equal(a.calculate(prep,{azimuth:180,altitude:4}).state,'low');assert.equal(a.calculate(a.prepare({features:[p([square],0,false)]},lat,lon),{azimuth:180,altitude:45}).state,'unavailable');
const hole=[[0,0],[30,0],[30,30],[0,30],[0,0]],inner=[[6,6],[24,6],[24,24],[6,24],[6,6]];assert(!a.inPolygon(15,15,[hole,inner]));assert(!a.rayIntersects([15,15],[15,20],[hole,inner]));assert(a.rayIntersects([15,15],[15,29],[hole,inner]));
// Overlapping building projections must be unioned at cell level, not counted twice.
const duplicate=a.prepare({features:[p([square]),p([square])]},lat,lon);assert.equal(a.calculate(duplicate,{azimuth:180,altitude:45}).cells,r.cells);
const outside=a.prepare({features:[p([[[500,500],[512,500],[512,512],[500,512],[500,500]]])]},lat,lon);assert.equal(a.calculate(outside,{azimuth:180,altitude:45}).cells,0);
assert(!a.prepare({features:Array(1001).fill(p([square]))},lat,lon).valid);assert.equal(a.calculate({valid:false,reason:'complexity'},{azimuth:180,altitude:45}).state,'unavailable');
console.log('PASS ombres au sol : sens, longueur, union, cour intérieure, nuit, horizon bas, hauteur absente et limite de calcul');
