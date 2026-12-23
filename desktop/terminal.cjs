const {ipcMain}=require('electron');
const {spawn}=require('node:child_process');
const fs=require('node:fs/promises');
let child=null;
function registerTerminal(win,getOrigin){
 const trusted=event=>{try{return event.sender===win.webContents && new URL(event.senderFrame.url).origin===getOrigin();}catch{return false;}};
 ipcMain.handle('terminal-start',async(event,command,cwd)=>{
  if(!trusted(event))return {ok:false,error:'Untrusted window'};
  if(child)return {ok:false,error:'A command is already running'};
  if(typeof command!=='string'||!command.trim()||command.length>4096||typeof cwd!=='string'||!require('node:path').isAbsolute(cwd))return {ok:false,error:'Invalid command or workspace'};
  try{if(!(await fs.stat(cwd)).isDirectory())throw Error('Workspace is not a directory');}catch(e){return {ok:false,error:String(e.message||e)};}
  try{
   const proc=spawn(command,{cwd,shell:true,windowsHide:true,stdio:['ignore','pipe','pipe']});child=proc;
   const emit=data=>{if(!win.isDestroyed())win.webContents.send('terminal-data',data);};
   proc.stdout.on('data',b=>emit({text:b.toString()}));
   proc.stderr.on('data',b=>emit({text:b.toString()}));
   proc.on('error',e=>emit({text:e.message+'\n'}));
   proc.on('close',code=>{if(child===proc)child=null;emit({done:true,exitCode:code});});
   return {ok:true};
  }catch(e){return {ok:false,error:String(e.message||e)};}
 });
 ipcMain.handle('terminal-stop',event=>{if(trusted(event))stop();});
 function stop(){if(!child)return;const proc=child;if(process.platform==='win32'&&proc.pid){spawn('taskkill',['/pid',String(proc.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'}).on('error',()=>proc.kill());}else proc.kill('SIGTERM');}
 win.on('closed',stop);
}
module.exports={registerTerminal};
