const fs=require('node:fs');
const path=require('node:path');
const packageRoot=path.resolve(path.dirname(require.resolve('monaco-editor')),'../..');
const source=path.join(packageRoot,'min','vs');
const destination=path.resolve(__dirname,'../public/monaco/vs');
if(!fs.existsSync(path.join(source,'loader.js')))throw Error('Monaco AMD assets were not found. Reinstall dependencies.');
fs.mkdirSync(path.dirname(destination),{recursive:true});
fs.cpSync(source,destination,{recursive:true,force:true});

