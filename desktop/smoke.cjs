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
  if(!await js("!!document.querySelector('.breadcrumb')&&!!document.querySelector('.statusbar')"))throw Error('Breadcrumbs or status bar missing');
  // Local mocks exercise the Agent tool stream and Edit review without a provider key.
  const originalContent=fs.readFileSync(path.resolve(__dirname,'../demo-workspace/src/index.ts'),'utf8');
  await js(`(function(){window.confirm=()=>true;const original=window.fetch.bind(window);const frame=e=>'data: '+JSON.stringify(e)+String.fromCharCode(10,10);
   window.fetch=(url,...args)=>{const u=String(url);
    if(u.endsWith('/agent/stream')){
     const events=[
      {type:'plan',steps:['Inspect workspace context','Plan and apply focused edits','Summarize results'],model:'smoke-model'},
      {type:'status',text:'Agent started',step:0,maxSteps:8,phase:'planning'},
      {type:'tool',id:'c1',name:'list_files',status:'running',input:{}},
      {type:'tool',id:'c1',name:'list_files',status:'done',input:{},output:'["src/index.ts"]',durationMs:120},
      {type:'message',text:'I inspected the workspace.'},
      {type:'tool',id:'c2',name:'edit_file',status:'running',input:{path:'src/index.ts'}},
      {type:'tool',id:'c2',name:'edit_file',status:'done',input:{path:'src/index.ts',content:'export const smoke = true;'},diff:'- old\\n+ export const smoke = true;',added:1,removed:1,durationMs:90},
      {type:'file-changed',path:'src/index.ts',original:${JSON.stringify(originalContent)},created:false,diff:'- old\\n+ export const smoke = true;',added:1,removed:1},
      {type:'status',text:'Done',step:1,maxSteps:8,phase:'done'},
      {type:'done',durationMs:250}
     ];
     return Promise.resolve(new Response(events.map(frame).join('')+'data: [DONE]'+String.fromCharCode(10,10),{status:200,headers:{'Content-Type':'text/event-stream'}}));
    }
    if(u.endsWith('/edit'))return Promise.resolve(new Response(JSON.stringify({summary:'Smoke proposal',files:[{path:'src/index.ts',content:'export const smoke = true;'}]}),{status:200,headers:{'Content-Type':'application/json'}}));
    return original(url,...args);
   };})()`);
  // Sidebar views: workspace search, source control, run and debug
  await js("Array.from(document.querySelectorAll('.rail button')).find(b=>b.title.includes('Search in files')).click()");
  await js("(function(){const el=document.querySelector('[aria-label=\"Search in workspace\"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'getGreeting');el.dispatchEvent(new Event('input',{bubbles:true}));})()");
  let searchResults=false;
  for(let i=0;i<40;i++){await sleep(200);searchResults=await js("!!document.querySelector('.search-match mark')");if(searchResults)break;}
  if(!searchResults)throw Error('Workspace search results did not render');
  await js("Array.from(document.querySelectorAll('.rail button')).find(b=>b.title.includes('Source Control')).click()");
  let gitView=false;
  for(let i=0;i<40;i++){await sleep(200);gitView=await js("!!document.querySelector('.git-view .git-commit-box')");if(gitView)break;}
  if(!gitView)throw Error('Source Control view did not load Git status');
  await js("Array.from(document.querySelectorAll('.rail button')).find(b=>b.title.includes('Run and Debug')).click()");
  let runView=false;
  for(let i=0;i<40;i++){await sleep(200);runView=await js("!!document.querySelector('.run-view .run-head')");if(runView)break;}
  if(!runView)throw Error('Run and Debug view did not render');

  // Dedicated Cursor-style Agent canvas
  await js("Array.from(document.querySelectorAll('.mode-tabs button')).find(b=>b.textContent.includes('Agent')).click()");
  if(!await js("!!document.querySelector('.agent-canvas')&&!!document.querySelector('.agent-controls')&&!!document.querySelector('.agent-timeline')"))throw Error('Agent canvas missing');
  await js("(function(){const el=document.querySelector('[aria-label=\"Ask AI assistant\"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'List the project files');el.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await sleep(150);
  await js("document.querySelector('[title=\"Send message\"]').click()");
  let agentDone=false;
  for(let i=0;i<80;i++){await sleep(250);agentDone=await js("!!document.querySelector('.agent-step.done')&&document.querySelector('.chat-body').innerText.includes('I inspected the workspace.')&&!!document.querySelector('.agent-changed-row')");if(agentDone)break;}
  if(!agentDone)throw Error('Agent canvas tool activity or changed files did not render: '+await js("document.querySelector('.chat-body')?.innerText.slice(-400)"));
  if(!await js("!!document.querySelector('.agent-plan-item')&&!!document.querySelector('.agent-diff')"))throw Error('Agent plan or diff preview missing');
  await js("document.querySelector('.agent-changed-revert').click()");
  let reverted=false;
  for(let i=0;i<40;i++){await sleep(200);reverted=await js("!document.querySelector('.agent-changed-row')");if(reverted)break;}
  if(!reverted)throw Error('Agent file revert did not clear changed file');

  // Normal mode: Edit review, split editor, outline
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
  await js("Array.from(document.querySelectorAll('.save-tab')).find(b=>b.title.includes('Split editor right')).click()");
  let groups=0;
  for(let i=0;i<40;i++){await sleep(200);groups=await js("document.querySelectorAll('.editor-group').length");if(groups>=2)break;}
  if(groups<2)throw Error('Split editor group did not render');

  // Interactive Git Bash terminal with multiple tabs
  let tabs=0;
  for(let i=0;i<40;i++){await sleep(250);tabs=await js("document.querySelectorAll('.terminal-tab').length");if(tabs>=1)break;}
  if(tabs<1)throw Error('Interactive Git Bash terminal tab did not open');
  const terminal=await js("new Promise(async(resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Terminal timeout')),15000);let out='';const off=window.desktop.onTerminalData(e=>{out+=e.text||'';if(out.includes('AkisTerminalSmoke')){clearTimeout(timer);off();resolve(out);}});const r=await window.desktop.createTerminal({cwd:"+JSON.stringify(path.resolve(__dirname,'..'))+"});if(!r.ok){clearTimeout(timer);off();reject(Error(r.error));return;}await window.desktop.sendTerminalInput(r.id,'echo AkisTerminalSmoke\\r');})");
  if(!terminal.includes('AkisTerminalSmoke'))throw Error('Terminal output missing');
  await js("document.querySelector('[aria-label=\"New terminal\"]').click()");
  let tabs2=0;
  for(let i=0;i<40;i++){await sleep(250);tabs2=await js("document.querySelectorAll('.terminal-tab').length");if(tabs2>=2)break;}
  if(tabs2<2)throw Error('Multiple terminal tabs did not open');
  console.log('Desktop smoke test passed: welcome, Monaco, breadcrumbs, workspace search, Git, Run view, Agent canvas with plan/diff/revert, edit review, split editor, interactive Git Bash and terminal tabs');
  await finish(0);
 }catch(e){console.error(e);await finish(1);}
});
