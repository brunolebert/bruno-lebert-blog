const assert=require('node:assert/strict'),fs=require('node:fs'),zlib=require('node:zlib'),crypto=require('node:crypto'),path=require('node:path');
const root=process.argv[2]||path.join(__dirname,'../../bruit-transport');
const lib=require('../../cim-bruit-transport.js');
const manifest=lib.validateIndex(JSON.parse(fs.readFileSync(path.join(root,'index.json'))));let n=0;
for(const [y,m] of Object.entries(manifest.rows)){
 const data=fs.readFileSync(path.join(root,m.path));assert.equal(data.length,m.bytes);assert.equal(crypto.createHash('sha256').update(data).digest('hex'),m.sha256);
 const tiles=JSON.parse(zlib.gunzipSync(data));assert.deepEqual(Object.keys(tiles).map(Number).sort((a,b)=>a-b),m.tiles);
 for(const tile of Object.values(tiles)){assert.equal(tile.length,4);for(let i=0;i<4;i++){let last=0;lib.ranges(tile[i],i,(st,len,v)=>{assert(st>=last);last=st+len;});}n++;}
}
assert.equal(n,85);
function sample(lon,lat){const p=lib.locate([lon,lat]),r=manifest.rows[p.y];if(!r?.tiles.includes(p.x))return [0,0,0,0];return lib.valueAt(JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root,r.path))))[p.x],p.offset);}
assert.deepEqual(sample(4.839669235,43.84299095),[55,0,0,0]);
assert.deepEqual(sample(4.840229765,43.84266463),[0,0,0,0]);
assert(lib.validDept('13036')&&lib.validDept('84007')&&!lib.validDept('31555'));assert.throws(()=>lib.locate([NaN,43]));assert.throws(()=>lib.ranges('AAAA',0,()=>{}));
assert(lib.viewportTiles(manifest,[4.83,43.83,4.85,43.85]).length>=1);assert.equal(lib.viewportTiles(manifest,[1.4,43.5,1.5,43.7]).length,0);
console.log('PASS 85 tuiles Cerema, 14 groupes hash exact, 2 parcelles Eyragues, hors couverture et rejet de flux invalides');
