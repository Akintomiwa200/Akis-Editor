const {app,BrowserWindow}=require('electron');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {registerTerminal}=require('./terminal.cjs');
app.disableHardwareAcceleration();
let server,backend,win;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function finish(code){
 try{if(win&&!win.isDestroyed())win.destroy();}catch{}
 if(server)await new Promise(r=>server.close(r));
 if(backend)await backend.close();
 app.exit(code);
}
app.whenReady().then(async()=>{
 try{
  const mod=await import('../backend/dist/main.js');backend=await mod.start();
  const root=path.resolve(__dirname,'../frontend/out');
  const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.txt':'text/plain','.svg':'image/svg+xml','.woff2':'font/woff2'};
  server=http.createServer((req,res)=>{
   let file;try{file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));}catch{res.writeHead(400).end();return;}
   if(file!==root&&!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
   if(file===root)file=path.join(root,'index.html');
   fs.readFile(file,(err,data)=>{if(err){res.writeHead(404).end();return;}res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(data);});
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(3000,'127.0.0.1',resolve);});
  win=new BrowserWindow({show:false,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false}});
  registerTerminal(win,()=> 'http://127.0.0.1:3000');
  await win.loadURL('http://127.0.0.1:3000');
  const js=s=>win.webContents.executeJavaScript(s);
  const welcome=await js("document.body.innerText.includes('Your coding workspace')");
  if(!welcome)throw Error('Welcome screen missing');
  await js("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Explore starter')).click()");
  let editorReady=false;
  for(let i=0;i<100;i++){await sleep(250);editorReady=await js("!!document.querySelector('.monaco-editor .view-lines')");if(editorReady)break;}
  if(!editorReady)throw Error('Monaco editor did not render');
  // Exercise edit review with a local mock; no provider request is made.
  await js("(function(){const original=window.fetch.bind(window);window.fetch=(url,...args)=>String(url).endsWith('/edit')?Promise.resolve(new Response(JSON.stringify({summary:'Smoke proposal',files:[{path:'src/index.ts',content:'export const smoke = true;'}]}),{status:200,headers:{'Content-Type':'application/json'}})):original(url,...args);Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Edit').click();const el=document.querySelector('[aria-label=\"Ask AI assistant\"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'Update the file');el.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await sleep(150);
  await js("document.querySelector('[title=\"Send message\"]').click()");
  let review=false;
  for(let i=0;i<80;i++){await sleep(250);review=await js("!!document.querySelector('.review-dialog .monaco-diff-editor')");if(review)break;}
  if(!review)throw Error('Edit review did not render');
  await js("Array.from(document.querySelectorAll('.review-footer button')).find(b=>b.textContent.includes('Apply selected')).click()");
  await sleep(300);
  if(!await js("!!document.querySelector('.tab .dot')"))throw Error('Applied edit did not mark the file dirty');
  const terminal=await js("new Promise(async(resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Terminal timeout')),10000);let out='';const off=window.desktop.onTerminalData(e=>{out+=e.text||'';if(e.done){clearTimeout(timer);off();resolve(out);}});const r=await window.desktop.startTerminal('echo AkisTerminalSmoke',"+JSON.stringify(path.resolve(__dirname,'..'))+");if(!r.ok){clearTimeout(timer);off();reject(Error(r.error));}})");
  if(!terminal.includes('AkisTerminalSmoke'))throw Error('Terminal output missing');
  console.log('Desktop smoke test passed: welcome, Monaco, edit review, terminal');
  await finish(0);
 }catch(e){console.error(e);await finish(1);}
});
