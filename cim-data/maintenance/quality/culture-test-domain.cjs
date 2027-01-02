'use strict';
const path=require('node:path');const root=path.resolve('cim-data');const previous=global.window;global.window={CIMCulture:{}};try{const lib=require(path.join(root,'cim-culture.js'));if(typeof lib.qualifyGroup!=='function')throw Error('Module culture non qualifiable');module.exports=lib;}finally{if(previous===undefined)delete global.window;else global.window=previous;}
