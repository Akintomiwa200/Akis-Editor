import 'reflect-metadata';
import { Body, Controller, Get, Module, Post, BadRequestException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
const currentFile = fileURLToPath(import.meta.url);
const __dirname = path.dirname(currentFile);
const projectRoot = path.resolve(__dirname, '../..');
const starterRoot = path.join(projectRoot, 'demo-workspace');
let root = starterRoot;
let apiKey = process.env.OPENAI_API_KEY || '';
let model = process.env.OPENAI_MODEL || 'gpt-4.1';
async function safe(name: string) {
  if(typeof name !== 'string' || path.isAbsolute(name)) throw new BadRequestException('Invalid path');
  const base=await fs.realpath(root);
  const target=path.resolve(base,name);
  if(target!==base && !target.startsWith(base+path.sep)) throw new BadRequestException('Invalid path');
  const real=await fs.realpath(target);
  if(real!==base && !real.startsWith(base+path.sep)) throw new BadRequestException('Invalid path');
  return real;
}
@Controller()
class WorkspaceController {
  @Get() health(){return {ok:true};}
  @Get('settings') settings(){return {ready:!!apiKey,model};}
  @Post('settings') updateSettings(@Body() b:{key?:string;model?:string}){
    if(typeof b.model!=='string' || !b.model.trim() || b.model.length>100) throw new BadRequestException('Enter a valid model name');
    if(b.key!==undefined && (typeof b.key!=='string' || b.key.length>500)) throw new BadRequestException('Invalid API key');
    if(b.key?.trim()) apiKey=b.key.trim();
    model=b.model.trim();
    return {ready:!!apiKey,model};
  }
  @Get('tree') async tree(){
    async function walk(dir:string, depth:number):Promise<unknown[]> {
      if(depth>7)return [];
      const entries=await fs.readdir(dir,{withFileTypes:true});
      return Promise.all(entries.filter(e=>!e.name.startsWith('.') && !['node_modules','dist','out'].includes(e.name) && !e.isSymbolicLink()).slice(0,300).map(async e=>{
        const full=path.join(dir,e.name);
        return {name:e.name,path:path.relative(root,full).replaceAll('\\','/'),directory:e.isDirectory(),children:e.isDirectory()?await walk(full,depth+1):undefined};
      }));
    }
    return {name:path.basename(root),path:root,entries:await walk(root,0)};
  }
  @Post('workspace') async workspace(@Body() b:{path:string}) {
    if(typeof b.path!=='string' || !path.isAbsolute(b.path)) throw new BadRequestException('Choose an absolute folder path');
    const next=await fs.realpath(b.path);
    if(!(await fs.stat(next)).isDirectory()) throw new BadRequestException('Not a folder');
    root=next;return {ok:true};
  }
  @Post('starter') starter(){root=starterRoot;return {ok:true};}
  @Post('read') async read(@Body() b:{path:string}) {
    const file=await safe(b.path);
    if((await fs.stat(file)).size>1000000) throw new BadRequestException('File too large');
    return {content:await fs.readFile(file,'utf8')};
  }
  @Post('create') async create(@Body() b:{name:string;directory:boolean}) {
    if(typeof b.name!=='string' || !b.name.trim() || path.isAbsolute(b.name) || b.name.includes('\\')) throw new BadRequestException('Enter a relative path');
    const parent=await safe(path.dirname(b.name));
    const name=path.basename(b.name);
    if(!name || name==='.' || name==='..') throw new BadRequestException('Invalid name');
    const target=path.join(parent,name);
    const sources=path.join(projectRoot,'sources');
    if(target===sources || target.startsWith(sources+path.sep)) throw new BadRequestException('Synced sources are read-only');
    if(b.directory) await fs.mkdir(target);
    else await fs.writeFile(target,'',{flag:'wx'});
    return {path:path.relative(await fs.realpath(root),target).replaceAll('\\','/')};
  }
  @Post('save') async save(@Body() b:{path:string;content:string}) {
    if(typeof b.content!=='string' || b.content.length>1000000) throw new BadRequestException('Invalid content');
    const file=await safe(b.path);
    const sources=path.join(projectRoot,'sources');
    if(file===sources || file.startsWith(sources+path.sep)) throw new BadRequestException('Synced sources are read-only');
    await fs.writeFile(file,b.content,'utf8');return {ok:true};
  }
  @Post('edit') async edit(@Body() b:{instruction:string;files:{path:string;content:string}[]}) {
    if(!apiKey)throw new BadRequestException('Connect an API key in Settings to use edit mode.');
    if(typeof b.instruction!=='string'||!b.instruction.trim()||!Array.isArray(b.files)||!b.files.length||b.files.length>12||
      b.files.some(f=>typeof f.path!=='string'||typeof f.content!=='string'||f.content.length>100000)||
      b.files.reduce((n,f)=>n+f.content.length,0)>300000)throw new BadRequestException('Provide up to 12 open files within the context limit.');
    const response=await fetch('https://api.openai.com/v1/chat/completions',{
      method:'POST',signal:AbortSignal.timeout(90000),
      headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json'},
      body:JSON.stringify({model,response_format:{type:'json_object'},messages:[
        {role:'system',content:'You are a coding assistant. Propose edits to the supplied files for the user instruction. Return JSON with summary (string) and files (array of objects with path and complete content). Only include supplied paths that need changes. Preserve unrelated code. Do not use markdown.'},
        {role:'user',content:JSON.stringify({instruction:b.instruction,files:b.files})}
      ]})
    });
    if(!response.ok)throw new BadRequestException('AI provider request failed ('+response.status+')');
    const data=await response.json() as {choices:{message:{content:string}}[]};
    let result:{summary?:unknown;files?:unknown};
    try{result=JSON.parse(data.choices[0]?.message?.content||'{}');}catch{throw new BadRequestException('The provider returned an invalid edit proposal');}
    if(!Array.isArray(result.files))throw new BadRequestException('The provider returned no file proposals');
    const allowed=new Set(b.files.map(f=>f.path)),seen=new Set<string>();
    const files=result.files.filter((f:{path?:unknown;content?:unknown})=>{
      if(!f||typeof f.path!=='string'||typeof f.content!=='string'||!allowed.has(f.path)||seen.has(f.path)||f.content.length>100000)return false;
      seen.add(f.path);return true;
    });
    return {summary:typeof result.summary==='string'?result.summary:'Changes prepared.',files};
  }
  @Post('complete') async complete(@Body() b:{before:string;after:string}) {
    if(!apiKey) throw new BadRequestException('Connect an API key in Settings to use completions.');
    if(typeof b.before!=='string' || typeof b.after!=='string') throw new BadRequestException('Invalid completion context');
    const response=await fetch('https://api.openai.com/v1/chat/completions',{
      method:'POST',signal:AbortSignal.timeout(30000),
      headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json'},
      body:JSON.stringify({model,messages:[
        {role:'system',content:'Complete the code at the cursor. Return only the exact text to insert, with no markdown or explanation. The user message contains the code before and after the cursor.'},
        {role:'user',content:'BEFORE CURSOR:\n'+b.before.slice(-12000)+'\nAFTER CURSOR:\n'+b.after.slice(0,4000)}
      ]})
    });
    if(!response.ok)throw new BadRequestException('AI provider request failed ('+response.status+')');
    const data=await response.json() as {choices:{message:{content:string}}[]};
    const text=(data.choices[0]?.message?.content||'').replace(/^```[^\n]*\n/,'').replace(/\n```\s*$/,'').slice(0,4000);
    return {text};
  }
  @Post('chat') async chat(@Body() b:{messages:{role:string;content:string}[];context?:string}) {
    if(!apiKey) throw new BadRequestException('Connect an API key in Settings to enable AI chat.');
    if(!Array.isArray(b.messages)) throw new BadRequestException('Invalid messages');
    const response=await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json'},body:JSON.stringify({model,messages:[{role:'system',content:'You are a coding assistant. Help with the current file. Provide code suggestions in fenced code blocks. Current file context:\n'+(b.context || '')},...b.messages.filter(m=>['user','assistant'].includes(m.role) && typeof m.content==='string').slice(-30)]})});
    if(!response.ok) throw new BadRequestException('AI provider request failed ('+response.status+')');
    const data=await response.json() as {choices:{message:{content:string}}[]};
    return {content:data.choices[0]?.message?.content || ''};
  }
}
@Module({controllers:[WorkspaceController]}) class AppModule {}
export async function start(){
  await fs.mkdir(root,{recursive:true});
  const app=await NestFactory.create<NestExpressApplication>(AppModule);
  app.useBodyParser('json',{limit:'1mb'});
  app.enableCors({origin:['http://127.0.0.1:3000','http://localhost:3000'],methods:['GET','POST']});
  await app.listen(3001,'127.0.0.1');
  return app;
}
if(process.argv[1] && path.resolve(process.argv[1])===currentFile) void start();
