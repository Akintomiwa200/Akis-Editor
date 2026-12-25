const {spawn,spawnSync}=require('node:child_process');
const path=require('node:path');
const children=[];let logs='';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function launch(name){
 if(!['backend','frontend'].includes(name))throw Error('Invalid service');
 const opts={cwd:path.resolve(__dirname,'..'),windowsHide:true,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:['ignore','pipe','pipe']};
 const p=process.platform==='win32'?spawn('cmd.exe',['/d','/s','/c','pnpm','--filter',name,'dev'],opts):spawn('pnpm',['--filter',name,'dev'],opts);
 children.push(p);
 for(const stream of [p.stdout,p.stderr])stream.on('data',b=>{logs=(logs+b.toString()).slice(-12000);});
 return p;
}
function stop(){for(const p of children){if(!p.pid||p.exitCode!==null)continue;if(process.platform==='win32')spawnSync('taskkill',['/PID',String(p.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});else p.kill('SIGTERM');}}
async function ready(url){for(let i=0;i<180;i++){try{const r=await fetch(url,{signal:AbortSignal.timeout(1500)});if(r.ok)return await r.text();}catch{}if(children.some(p=>p.exitCode!==null))throw Error('A dev service exited');await sleep(500);}throw Error('Timed out waiting for '+url);}
async function post(route,body){const r=await fetch('http://127.0.0.1:3001/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,data:await r.json().catch(()=>({}))};}
async function main(){
 for(const port of [3000,3001]){try{await fetch('http://127.0.0.1:'+port,{signal:AbortSignal.timeout(1000)});throw Error('Port '+port+' is already in use');}catch(e){if(e.message.includes('already in use'))throw e;}}
 launch('backend');launch('frontend');
 try{
  const api=await ready('http://127.0.0.1:3001');if(!api.includes('"ok":true'))throw Error('Unexpected API response');
  const page=await ready('http://127.0.0.1:3000');if(!page.includes('Akis')||!page.includes('Normal')||!page.includes('Agent'))throw Error('Workspace shell / mode switch missing');
  await ready('http://127.0.0.1:3000/monaco/vs/loader.js');
  const ctx=await post('context',{query:'greeting'});
  const ok=s=>s>=200&&s<300;
  if(!ok(ctx.status)||!Array.isArray(ctx.data.files))throw Error('Context search endpoint failed: '+ctx.status+' '+JSON.stringify(ctx.data));
  const search=await post('search',{query:'getGreeting',wholeWord:true});
  if(!ok(search.status)||!search.data.files?.length)throw Error('Workspace search endpoint failed: '+search.status+' '+JSON.stringify(search.data));
  const regex=await post('search',{query:'[',regex:true});
  if(regex.status!==400)throw Error('Invalid regex was not rejected');
  const replace=await post('replace',{query:'getGreeting',replacement:'getGreeting'});
  if(!ok(replace.status)||typeof replace.data.replacements!=='number')throw Error('Workspace replace endpoint failed: '+replace.status+' '+JSON.stringify(replace.data));
  const git=await post('git',{action:'status'});
  if(!ok(git.status)||typeof git.data.repo!=='boolean')throw Error('Git status endpoint failed: '+git.status+' '+JSON.stringify(git.data));
  const badGit=await post('git',{action:'malicious'});
  if(badGit.status!==400)throw Error('Unknown git action was not rejected');
  const badRevert=await post('revert',{path:'../outside.txt',content:'x'});
  if(badRevert.status!==400)throw Error('Path traversal in revert was not rejected');
  const agent=await fetch('http://127.0.0.1:3001/agent/stream',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages:[{role:'user',content:'hi'}]})});
  if(agent.status!==400)throw Error('Agent endpoint did not validate API key');
  const approval=await post('agent/approval',{id:'missing',approved:true,scope:'kind'});
  if(!ok(approval.status)||approval.data.ok!==false)throw Error('Approval endpoint failed: '+approval.status+' '+JSON.stringify(approval.data));
  try{
   const events=await fetch('http://127.0.0.1:3001/events',{signal:AbortSignal.timeout(2500)});
   if(!events.ok||!(await events.text()).includes('"connected"'))throw Error('Live workspace events failed');
  }catch(e){if(e.message!=='This operation was aborted'&&e.name!=='TimeoutError')throw e;}
  console.log('Development services passed: API, Normal/Agent shell, local Monaco, context search, workspace search/replace, Git CLI, path safety, agent validation and live events');
 }finally{stop();}
}
main().catch(e=>{stop();console.error(e.message+'\n'+logs);process.exitCode=1;});
