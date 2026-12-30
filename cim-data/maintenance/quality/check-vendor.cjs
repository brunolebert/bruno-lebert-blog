// Bibliothèques figées. Assets du paquet npm comparés octet à octet après vérification dist.integrity.
const fs=require('node:fs');const path=require('node:path');const crypto=require('node:crypto');const assert=require('node:assert/strict');
const expected={
  "leaflet-1.9.4/leaflet.css": "a7837102824184820dfa198d1ebcd109ff6d0ff9a2672a074b9a1b4d147d04c6",
  "leaflet-1.9.4/LICENSE": "53e8dc25862014e4324741ca18fbe3611e11d42ef69f59f86ea8c5389647d4cb",
  "leaflet-1.9.4/leaflet.js": "db49d009c841f5ca34a888c96511ae936fd9f5533e90d8b2c4d57596f4e5641a",
  "maplibre-6.23.1/LICENSE.txt": "ee5fc05a0677eaf69601d2c7db0d9ecd6cc27c3abc1d0733bc9ed34707cf8ef2",
  "maplibre-6.23.1/maplibre-gl-worker.mjs": "e3fcb6ebf12f6192267019387b9d430c84303a78102e8270340f5366099dbd57",
  "maplibre-6.23.1/maplibre-gl.mjs": "f99eb3be858d8282bb7d02c7b5523e733b5a1dbd2ed9fcd80ca0439d9ee2b2f5",
  "maplibre-6.23.1/maplibre-gl.css": "f93fe18e5d97ae0253cd2466781e5fb0f44504f89506b8d7a6eb5913c10a5f08",
  "leaflet-1.9.4/images/marker-icon.png": "574c3a5cca85f4114085b6841596d62f00d7c892c7b03f28cbfa301deb1dc437",
  "leaflet-1.9.4/images/layers.png": "1dbbe9d028e292f36fcba8f8b3a28d5e8932754fc2215b9ac69e4cdecf5107c6",
  "leaflet-1.9.4/images/marker-icon-2x.png": "00179c4c1ee830d3a108412ae0d294f55776cfeb085c60129a39aa6fc4ae2528",
  "leaflet-1.9.4/images/marker-shadow.png": "264f5c640339f042dd729062cfc04c17f8ea0f29882b538e3848ed8f10edb4da",
  "leaflet-1.9.4/images/layers-2x.png": "066daca850d8ffbef007af00b06eac0015728dee279c51f3cb6c716df7c42edf"
};
for(const [f,h] of Object.entries(expected))assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.resolve(__dirname,'../../vendor',f))).digest('hex'),h,f);
console.log('PASS bibliothèques cartographiques locales : '+Object.keys(expected).length+' empreintes exactes');
