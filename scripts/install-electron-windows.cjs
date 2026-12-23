// Windows fallback for slow Electron downloads. Uses the package's official checksum.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {execFile}=require('node:child_process'),{promisify}=require('node:util'),{createRequire}=require('node:module');
const run=promisify(execFile);
async function main(){
 if(process.platform!=='win32'||process.arch!=='x64')throw Error('Use pnpm --filter desktop exec install-electron on this platform.');
 const pkgFile=createRequire(path.resolve(__dirname,'../desktop/package.json')).resolve('electron/package.json'),pkg=JSON.parse(fs.readFileSync(pkgFile,'utf8')),pkgDir=path.dirname(pkgFile);
 const dist=path.join(pkgDir,'dist'),exe=path.join(dist,'electron.exe');
 if(fs.existsSync(exe)&&fs.existsSync(path.join(pkgDir,'path.txt'))){console.log('Electron already installed');return;}
 if(fs.existsSync(dist))throw Error('An incomplete Electron dist exists. Inspect it before retrying.');
 const name='electron-v'+pkg.version+'-win32-x64.zip';
 const expected=JSON.parse(fs.readFileSync(path.join(pkgDir,'checksums.json'),'utf8'))[name];
 if(!expected)throw Error('Official checksum missing');
 const url='https://github.com/electron/electron/releases/download/v'+pkg.version+'/'+name;
 const base=['--fail','--silent','--show-error','--location','--connect-timeout','20','--max-time','240'];
 const header=await run('curl.exe',[...base,'--range','0-0','--dump-header','-','--output','NUL',url],{maxBuffer:1024*1024});
 const match=header.stdout.match(/content-range:\s*bytes\s+0-0\/(\d+)/i);
 if(!match)throw Error('Download server does not support byte ranges');
 const size=Number(match[1]),count=16;
 const tempRoot=path.resolve(os.tmpdir()),dir=fs.mkdtempSync(path.join(tempRoot,'akis-electron-'));
 try{
  console.log('Downloading '+Math.round(size/1024/1024)+' MB in '+count+' sections');
  await Promise.all(Array.from({length:count},async(_,i)=>{
   const start=Math.floor(size*i/count),end=Math.floor(size*(i+1)/count)-1,file=path.join(dir,String(i));
   await run('curl.exe',[...base,'--retry','2','--range',start+'-'+end,'--output',file,url]);
   if(fs.statSync(file).size!==end-start+1)throw Error('Invalid section '+i);
  }));
  const zip=path.join(dir,name),fd=fs.openSync(zip,'w'),hash=crypto.createHash('sha256');
  try{for(let i=0;i<count;i++){const b=fs.readFileSync(path.join(dir,String(i)));hash.update(b);fs.writeSync(fd,b);}}finally{fs.closeSync(fd);}
  if(hash.digest('hex').toLowerCase()!==expected.toLowerCase())throw Error('Electron checksum mismatch');
  const {extract}=createRequire(pkgFile)('@electron-internal/extract-zip');
  await extract(zip,{dir:dist});
  const types=path.join(dist,'electron.d.ts');if(fs.existsSync(types))fs.renameSync(types,path.join(pkgDir,'electron.d.ts'));
  fs.writeFileSync(path.join(pkgDir,'path.txt'),'electron.exe');
  console.log('Electron installed; official SHA-256 verified');
 }finally{
  if(path.dirname(path.resolve(dir))!==tempRoot||!path.basename(dir).startsWith('akis-electron-'))throw Error('Invalid cleanup path');
  fs.rmSync(dir,{recursive:true,force:true});
 }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});

