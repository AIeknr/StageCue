'use strict';
const fs=require('node:fs'),path=require('node:path');

// Keep the active catalog first. A newly created, empty profile must not shadow an upgrade.
module.exports=function profile(current,appData){
 const dirs=[...new Set([current,...['Xdd ProMax','StageCue','响当当ProMax'].map(name=>path.join(appData,name))])];
 const withCatalog=dirs.find(dir=>fs.existsSync(path.join(dir,'projects-v21.json')));
 if(withCatalog)return withCatalog;
 const withSettings=dirs.find(dir=>['close-to-tray','Local Storage'].some(f=>fs.existsSync(path.join(dir,f))));
 return withSettings||current;
};
