import {BadRequestException} from '@nestjs/common';
import type {ServerResponse} from 'node:http';
import {watch} from 'node:fs';

type Message={role:string;content:string};
export async function streamChat(res:ServerResponse,key:string,model:string,messages:Message[],context:string) {
 if(!key)throw new BadRequestException('Connect an API key in Settings to enable AI chat.');
 if(!Array.isArray(messages)||!messages.length)throw new BadRequestException('Invalid messages');
 const abort=new AbortController();
 const onClose=()=>abort.abort();res.on('close',onClose);
 try{
  const upstream=await fetch('https://api.openai.com/v1/chat/completions',{
   method:'POST',signal:AbortSignal.any([abort.signal,AbortSignal.timeout(120000)]),
   headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
   body:JSON.stringify({model,stream:true,messages:[
    {role:'system',content:'You are a helpful coding assistant in Akis Studio. Use the provided project context when relevant. Use fenced code blocks for code.\n'+(typeof context==='string'?context.slice(0,60000):'')},
    ...messages.filter(m=>m&&['user','assistant'].includes(m.role)&&typeof m.content==='string').slice(-30).map(m=>({role:m.role,content:m.content.slice(0,20000)}))
   ]})
  });
  if(!upstream.ok||!upstream.body)throw new BadRequestException('AI provider request failed ('+upstream.status+')');
  res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});
  res.flushHeaders();
  const reader=upstream.body.getReader();
  while(!abort.signal.aborted){const {done,value}=await reader.read();if(done)break;res.write(Buffer.from(value));}
 }catch(e){
  if(!res.headersSent&&!abort.signal.aborted)throw e instanceof BadRequestException?e:new BadRequestException('AI connection failed');
  if(!abort.signal.aborted&&!res.destroyed)res.write('data: '+JSON.stringify({error:{message:'AI stream interrupted'}})+'\n\n');
 }finally{res.off('close',onClose);if(res.headersSent&&!res.destroyed)res.end();}
}
export function watchWorkspace(root:string,res:ServerResponse){
 res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});
 res.write('data: {"type":"connected"}\n\n');
 let watcher:ReturnType<typeof watch>|undefined;
 try{
  watcher=watch(root,{recursive:true},(type,filename)=>{
   const file=filename?.toString().replaceAll('\\','/')||'';
   if(file.split('/').some(p=>p.startsWith('.')||['node_modules','dist','out','coverage'].includes(p)))return;
   if(!res.destroyed)res.write('data: '+JSON.stringify({type,path:file})+'\n\n');
  });
  watcher.on('error',()=>{if(!res.destroyed)res.write('data: {"type":"watch-error"}\n\n');});
 }catch{res.write('data: {"type":"watch-error"}\n\n');}
 const heartbeat=setInterval(()=>{if(!res.destroyed)res.write(': heartbeat\n\n');},20000);
 heartbeat.unref();
 res.on('close',()=>{clearInterval(heartbeat);watcher?.close();});
}
