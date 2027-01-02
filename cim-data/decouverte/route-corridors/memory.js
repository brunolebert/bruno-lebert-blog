(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.CIMRouteMemory=factory();})(typeof globalThis==='object'?globalThis:this,function(){'use strict';const KEY='cim.route.heard.v1',VERSION='20270102-1';
function create(storage,consent=false){let ids=new Set(),available=!!consent;function read(){if(!available)return;try{const raw=storage.getItem(KEY);if(raw){const j=JSON.parse(raw);if(j.version===VERSION&&Array.isArray(j.ids))ids=new Set(j.ids.filter(x=>typeof x==='string'&&/^[a-z-]{1,32}$/.test(x)).slice(0,1000));}}catch{available=false;}}
function save(){if(!available)return;try{storage.setItem(KEY,JSON.stringify({version:VERSION,ids:[...ids]}));}catch{available=false;}}
read();return {known:()=>[...ids],mark(id){if(typeof id==='string'&&/^[a-z-]{1,32}$/.test(id)){ids.add(id);save()}},erase(){ids.clear();try{storage?.removeItem(KEY)}catch{available=false}},get persistent(){return available}};
}return{create,KEY,VERSION};
});
