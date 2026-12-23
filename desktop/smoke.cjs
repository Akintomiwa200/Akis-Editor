const {app,BrowserWindow}=require('electron');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {registerTerminal}=require('./terminal.cjs');
app.disableHardwareAcceleration();
let server,backend,win;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function finish(code){
 try{await win.webContents.executeJavaScript('window.desktop && window.desktop.closeAllTerminals()');}catch{}
 try{if(win&&!win.isDestroyed())win.destroy();}catch{}
 try{if(server)await new Promise(r=>server.close(r));}catch{}
 try{if(backend)await backend.close();}catch(e){console.error('Backend shutdown:',e);}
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
  const welcome=await js("document.body.innerText.includes('Build software, faster.')");
  if(!welcome)throw Error('Welcome screen missing');
  await js("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Open starter workspace')).click()");
  let editorReady=false;
  for(let i=0;i<100;i++){await sleep(250);editorReady=await js("!!document.querySelector('.monaco-editor .view-lines')");if(editorReady)break;}
  if(!editorReady)throw Error('Monaco editor did not render');
  const modes=await js("!!document.querySelector('.mode-tabs button')&&document.body.innerText.includes('Normal')&&document.body.innerText.includes('Agent')");
  if(!modes)throw Error('Normal/Agent mode switch missing');
  // Local mocks exercise the Agent tool stream and Edit review without a provider key.
  await js("(function(){const original=window.fetch.bind(window);const frame=e=>'data: '+JSON.stringify(e)+String.fromCharCode(10,10);window.fetch=(url,...args)=>{const u=String(url);if(u.endsWith('/agent/stream')){const events=[{type:'status',text:'Agent started',step:0,maxSteps:8},{type:'tool',id:'c1',name:'list_files',status:'running',input:{}},{type:'tool',id:'c1',name:'list_files',status:'done',input:{},output:'[\"src/index.ts\"]'},{type:'message',text:'I inspected the workspace.'},{type:'status',text:'Done',step:1,maxSteps:8},{type:'done'}];return Promise.resolve(new Response(events.map(frame).join('')+'data: [DONE]'+String.fromCharCode(10,10),{status:200,headers:{'Content-Type':'text/event-stream'}}));}if(u.endsWith('/edit'))return Promise.resolve(new Response(JSON.stringify({summary:'Smoke proposal',files:[{path:'src/index.ts',content:'export const smoke = true;'}]}),{status:200,headers:{'Content-Type':'application/json'}}));return original(url,...args);};})()");
  await js("Array.from(document.querySelectorAll('.mode-tabs button')).find(b=>b.textContent.includes('Agent')).click()");
  if(!await js("!!document.querySelector('.agent-controls')"))throw Error('Agent controls missing');
  await js("(function(){const el=document.querySelector('[aria-label=\"Ask AI assistant\"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'List the project files');el.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await sleep(150);
  await js("document.querySelector('[title=\"Send message\"]').click()");
  let agentDone=false;
  for(let i=0;i<80;i++){await sleep(250);agentDone=await js("!!document.querySelector('.agent-step.done')&&document.querySelector('.chat-body').innerText.includes('I inspected the workspace.')");if(agentDone)break;}
  if(!agentDone)throw Error('Agent tool activity did not render');
  await js("Array.from(document.querySelectorAll('.mode-tabs button')).find(b=>b.textContent.includes('Normal')).click()");
  await js("(function(){Array.from(document.querySelectorAll('.mode-switch button')).find(b=>b.textContent==='Edit').click();const el=document.querySelector('[aria-label=\"Ask AI assistant\"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'Update the file');el.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await sleep(150);
  await js("document.querySelector('[title=\"Send message\"]').click()");
  let review=false;
  for(let i=0;i<80;i++){await sleep(250);review=await js("!!document.querySelector('.review-dialog .monaco-diff-editor')");if(review)break;}
  if(!review)throw Error('Edit review did not render: '+await js("JSON.stringify({status:document.querySelector('.status-middle')?.textContent,chat:document.querySelector('.chat-body')?.innerText.slice(-400),review:!!document.querySelector('.review-dialog')})"));
  await js("Array.from(document.querySelectorAll('.review-footer button')).find(b=>b.textContent.includes('Apply selected')).click()");
  await sleep(300);
  if(!await js("!!document.querySelector('.tab .dot')"))throw Error('Applied edit did not mark the file dirty');
  let tabs=0;
  for(let i=0;i<40;i++){await sleep(250);tabs=await js("document.querySelectorAll('.terminal-tab').length");if(tabs>=1)break;}
  if(tabs<1)throw Error('Interactive Git Bash terminal tab did not open');
  const terminal=await js("new Promise(async(resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Terminal timeout')),15000);let out='';const off=window.desktop.onTerminalData(e=>{out+=e.text||'';if(out.includes('AkisTerminalSmoke')){clearTimeout(timer);off();resolve(out);}});const r=await window.desktop.createTerminal({cwd:"+JSON.stringify(path.resolve(__dirname,'..'))+"});if(!r.ok){clearTimeout(timer);off();reject(Error(r.error));return;}await window.desktop.sendTerminalInput(r.id,'echo AkisTerminalSmoke\\r');})");
  if(!terminal.includes('AkisTerminalSmoke'))throw Error('Terminal output missing');
  await js("document.querySelector('[aria-label=\"New terminal\"]').click()");
  let tabs2=0;
  for(let i=0;i<40;i++){await sleep(250);tabs2=await js("document.querySelectorAll('.terminal-tab').length");if(tabs2>=2)break;}
  if(tabs2<2)throw Error('Multiple terminal tabs did not open');
  console.log('Desktop smoke test passed: welcome, Monaco, Normal/Agent modes, agent tool stream, edit review, interactive Git Bash and terminal tabs');
  await finish(0);
 }catch(e){console.error(e);await finish(1);}
});
