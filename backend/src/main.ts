import 'reflect-metadata';
import { Body, Controller, Get, Module, Post, Res, BadRequestException } from '@nestjs/common';
import type { ServerResponse } from 'node:http';
import { streamChat, watchWorkspace } from './live.js';
import { searchContext } from './context.js';
import { searchWorkspace, replaceWorkspace, compileSearchPattern } from './search.js';
import { gitStatus, gitDiff, gitStage, gitUnstage, gitDiscard, gitCommit, gitLog, gitBranches, gitInit } from './git.js';
import { respondApproval, streamAgent } from './agent.js';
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

async function workspaceRoot() {
  return fs.realpath(root);
}

async function safe(name: string, options?: { allowMissing?: boolean }) {
  if (typeof name !== 'string' || !name.trim() || path.isAbsolute(name)) throw new BadRequestException('Invalid path');
  const base = await workspaceRoot();
  const target = path.resolve(base, name);
  if (target !== base && !target.startsWith(base + path.sep)) throw new BadRequestException('Invalid path');
  if (options?.allowMissing) {
    const parent = await fs.realpath(path.dirname(target)).catch(() => null);
    if (!parent || (parent !== base && !parent.startsWith(base + path.sep))) throw new BadRequestException('Invalid path');
    return target;
  }
  const real = await fs.realpath(target).catch(() => null);
  if (!real || (real !== base && !real.startsWith(base + path.sep))) throw new BadRequestException('Invalid path');
  return real;
}

function assertEditable(file: string) {
  const sources = path.join(projectRoot, 'sources');
  if (file === sources || file.startsWith(sources + path.sep)) throw new BadRequestException('Synced sources are read-only');
}

async function walk(dir: string, depth: number): Promise<unknown[]> {
  if (depth > 8) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const visible = entries
    .filter((e) => !e.name.startsWith('.') && !['node_modules', 'dist', 'out', '.next', 'coverage'].includes(e.name) && !e.isSymbolicLink())
    .slice(0, 400)
    .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
  return Promise.all(visible.map(async (e) => {
    const full = path.join(dir, e.name);
    return {
      name: e.name,
      path: path.relative(root, full).replaceAll('\\', '/'),
      directory: e.isDirectory(),
      children: e.isDirectory() ? await walk(full, depth + 1) : undefined,
    };
  }));
}

@Controller()
class WorkspaceController {
  @Get('events') async events(@Res() res:ServerResponse) { watchWorkspace(await workspaceRoot(),res); }
  @Post('context') async context(@Body() b:{query:string}) {
    if(typeof b.query!=='string'||b.query.length>2000)throw new BadRequestException('Invalid search query');
    return searchContext(await workspaceRoot(),b.query);
  }
  @Post('search') async search(@Body() b:{query:string;regex?:boolean;caseSensitive?:boolean;wholeWord?:boolean;include?:string;exclude?:string;files?:string[];maxMatches?:number}) {
    try{compileSearchPattern(b||{});}catch(e){throw new BadRequestException(e instanceof Error?e.message:'Invalid search');}
    return searchWorkspace(await workspaceRoot(),b||{query:''});
  }
  @Post('replace') async replace(@Body() b:{query:string;replacement:string;regex?:boolean;caseSensitive?:boolean;wholeWord?:boolean;include?:string;exclude?:string;files?:string[]}) {
    try{compileSearchPattern(b||{});}catch(e){throw new BadRequestException(e instanceof Error?e.message:'Invalid search');}
    return replaceWorkspace(await workspaceRoot(),b||{query:'',replacement:''});
  }
  @Post('git') async git(@Body() b:{action:string;files?:string[];message?:string;path?:string;staged?:boolean;count?:number}) {
    const base=await workspaceRoot();
    try{
      switch(b?.action){
        case 'status': return await gitStatus(base);
        case 'init': return await gitInit(base);
        case 'diff': return await gitDiff(base,b.path||'',b.staged===true);
        case 'stage': return await gitStage(base,b.files||[]);
        case 'unstage': return await gitUnstage(base,b.files||[]);
        case 'discard': return await gitDiscard(base,b.files||[]);
        case 'commit': return await gitCommit(base,b.message||'');
        case 'log': return {entries:await gitLog(base,b.count||12)};
        case 'branches': return {branches:await gitBranches(base)};
        default: throw new BadRequestException('Unknown git action');
      }
    }catch(e){throw new BadRequestException(e instanceof Error?e.message:'Git command failed');}
  }
  @Post('revert') async revert(@Body() b:{path:string;content?:string;isNew?:boolean}) {
    if(typeof b.path!=='string')throw new BadRequestException('Invalid path');
    const file=await safe(b.path);
    assertEditable(file);
    if(b.isNew){
      await fs.rm(file,{force:false});
      return {ok:true,action:'deleted'};
    }
    if(typeof b.content!=='string'||b.content.length>1000000)throw new BadRequestException('Invalid content');
    await fs.writeFile(file,b.content,'utf8');
    return {ok:true,action:'restored'};
  }
  @Post('chat/stream') async stream(@Body() b:{messages:{role:string;content:string}[];context?:string},@Res() res:ServerResponse) {
    if(!apiKey)throw new BadRequestException('Connect an API key in Settings to enable AI chat.');
    try{await streamChat(res,apiKey,model,b.messages,b.context||'');}
    catch(e){if(!res.headersSent)throw new BadRequestException(e instanceof Error?e.message:'AI connection failed');}
  }
  @Post('agent/stream') async agent(@Body() b:{messages:{role:string;content:string}[];context?:string;autoApply?:boolean;autoRun?:boolean},@Res() res:ServerResponse) {
    if(!apiKey)throw new BadRequestException('Connect an API key in Settings to enable Agent mode.');
    try{
      await streamAgent(res,apiKey,model,b.messages,b.context||'',{
        autoApply:b.autoApply!==false,
        autoRun:b.autoRun===true,
        ctx:{
          root:workspaceRoot,
          safe,
          assertEditable,
          tree:async()=>{const base=await workspaceRoot();return walk(base,0);}
        }
      });
    }catch(e){if(!res.headersSent)throw new BadRequestException(e instanceof Error?e.message:'Agent request failed');}
  }
  @Post('agent/approval') approval(@Body() b:{id:string;approved:boolean;scope?:'once'|'kind'|'all'}) {
    if(typeof b.id!=='string'||typeof b.approved!=='boolean')throw new BadRequestException('Invalid approval');
    if(b.scope&&!['once','kind','all'].includes(b.scope))throw new BadRequestException('Invalid approval scope');
    return {ok:respondApproval(b.id,b.approved,b.scope)};
  }

  @Get() health() { return { ok: true }; }

  @Get('settings') settings() { return { ready: !!apiKey, model }; }

  @Post('settings') updateSettings(@Body() b: { key?: string; model?: string }) {
    if (typeof b.model !== 'string' || !b.model.trim() || b.model.length > 100) throw new BadRequestException('Enter a valid model name');
    if (b.key !== undefined && (typeof b.key !== 'string' || b.key.length > 500)) throw new BadRequestException('Invalid API key');
    if (b.key?.trim()) apiKey = b.key.trim();
    model = b.model.trim();
    return { ready: !!apiKey, model };
  }

  @Get('tree') async tree() {
    const base = await workspaceRoot();
    return { name: path.basename(base), path: base, entries: await walk(base, 0) };
  }

  @Post('workspace') async workspace(@Body() b: { path: string }) {
    if (typeof b.path !== 'string' || !path.isAbsolute(b.path)) throw new BadRequestException('Choose an absolute folder path');
    const next = await fs.realpath(b.path).catch(() => null);
    if (!next || !(await fs.stat(next).catch(() => null))?.isDirectory()) throw new BadRequestException('Folder not found');
    root = next;
    return { ok: true, name: path.basename(root), path: root };
  }

  @Post('starter') async starter() {
    root = starterRoot;
    await fs.mkdir(root, { recursive: true });
    return { ok: true, name: path.basename(root), path: root };
  }

  @Post('read') async read(@Body() b: { path: string }) {
    const file = await safe(b.path);
    const stat = await fs.stat(file);
    if (stat.isDirectory()) throw new BadRequestException('Cannot open a folder');
    if (stat.size > 1000000) throw new BadRequestException('File too large');
    return { content: await fs.readFile(file, 'utf8') };
  }

  @Post('create') async create(@Body() b: { name: string; directory: boolean }) {
    if (typeof b.name !== 'string' || !b.name.trim() || path.isAbsolute(b.name) || b.name.includes('\\')) throw new BadRequestException('Enter a relative path');
    const normalized = b.name.replaceAll('\\', '/').replace(/^\/+/, '');
    const base = await workspaceRoot();
    const target = path.resolve(base, normalized);
    if (target !== base && !target.startsWith(base + path.sep)) throw new BadRequestException('Invalid path');
    assertEditable(target);
    const parent = path.dirname(target);
    const parentReal = await fs.realpath(parent).catch(() => null);
    if (!parentReal || (parentReal !== base && !parentReal.startsWith(base + path.sep))) throw new BadRequestException('Parent folder does not exist');
    const name = path.basename(target);
    if (!name || name === '.' || name === '..') throw new BadRequestException('Invalid name');
    const finalPath = path.join(parentReal, name);
    if (b.directory) await fs.mkdir(finalPath);
    else await fs.writeFile(finalPath, '', { flag: 'wx' });
    return { path: path.relative(await workspaceRoot(), finalPath).replaceAll('\\', '/') };
  }

  @Post('save') async save(@Body() b: { path: string; content: string; create?: boolean }) {
    if (typeof b.content !== 'string' || b.content.length > 1000000) throw new BadRequestException('Invalid content');
    const file = await safe(b.path,b.create?{allowMissing:true}:undefined);
    assertEditable(file);
    if(b.create){assertEditable(await fs.realpath(path.dirname(file)));await fs.writeFile(file,b.content,{encoding:'utf8',flag:'wx'});return {ok:true};}
    const stat = await fs.stat(file);
    if (stat.isDirectory()) throw new BadRequestException('Cannot save a folder');
    await fs.writeFile(file, b.content, 'utf8');
    return { ok: true };
  }

  @Post('delete') async remove(@Body() b: { path: string }) {
    const file = await safe(b.path);
    assertEditable(file);
    const base = await workspaceRoot();
    if (file === base) throw new BadRequestException('Cannot delete the workspace root');
    const stat = await fs.stat(file);
    await fs.rm(file, { recursive: stat.isDirectory(), force: false });
    return { ok: true };
  }

  @Post('rename') async rename(@Body() b: { path: string; name: string }) {
    if (typeof b.name !== 'string' || !b.name.trim() || b.name.includes('/') || b.name.includes('\\')) throw new BadRequestException('Enter a valid name');
    const file = await safe(b.path);
    assertEditable(file);
    const base = await workspaceRoot();
    if (file === base) throw new BadRequestException('Cannot rename the workspace root');
    const next = path.join(path.dirname(file), b.name.trim());
    if (next !== base && !next.startsWith(base + path.sep)) throw new BadRequestException('Invalid path');
    await fs.rename(file, next);
    return { path: path.relative(base, next).replaceAll('\\', '/') };
  }

  @Post('edit') async edit(@Body() b:{instruction:string;files:{path:string;content:string}[];directories?:string[]}) {
    if(!apiKey)throw new BadRequestException('Connect an API key in Settings to use edit mode.');
    if(typeof b.instruction!=='string'||!b.instruction.trim()||!Array.isArray(b.files)||b.files.length>12||
      b.files.some(f=>!f||typeof f.path!=='string'||typeof f.content!=='string'||f.content.length>100000)||
      b.files.reduce((n,f)=>n+f.content.length,0)>300000)throw new BadRequestException('Provide up to 12 open files within the context limit.');
    const directories=Array.isArray(b.directories)?b.directories.filter(d=>typeof d==='string').slice(0,1500):[''];
    const response=await fetch('https://api.openai.com/v1/chat/completions',{
      method:'POST',signal:AbortSignal.timeout(90000),
      headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json'},
      body:JSON.stringify({model,response_format:{type:'json_object'},messages:[
        {role:'system',content:'You are a coding assistant. Propose edits and new files for the user instruction. Return JSON with summary (string) and files (array of objects with path and complete content). For existing files, only edit supplied files. New files must be in one of the supplied directories. Preserve unrelated code. Do not use markdown.'},
        {role:'user',content:JSON.stringify({instruction:b.instruction,files:b.files,directories})}
      ]})
    });
    if(!response.ok)throw new BadRequestException('AI provider request failed ('+response.status+')');
    const data=await response.json() as {choices:{message:{content:string}}[]};
    let result:{summary?:unknown;files?:unknown};
    try{result=JSON.parse(data.choices[0]?.message?.content||'{}');}catch{throw new BadRequestException('The provider returned an invalid edit proposal');}
    if(!Array.isArray(result.files))throw new BadRequestException('The provider returned no file proposals');
    const allowed=new Set(b.files.map(f=>f.path)),seen=new Set<string>();
    const files:{path:string;content:string;isNew:boolean}[]=[];
    for(const f of result.files.slice(0,30)){
      if(!f||typeof f.path!=='string'||typeof f.content!=='string'||f.content.length>100000)continue;
      const p=f.path.replaceAll('\\','/');
      if(seen.has(p))continue;
      let isNew=!allowed.has(p);
      if(isNew){
        const parts=p.split('/');
        if(p.length>240||path.isAbsolute(p)||path.win32.isAbsolute(p)||parts.some((x:string)=>!x||x.startsWith('.')||x.includes(':'))||
          !directories.includes(parts.slice(0,-1).join('/')))continue;
        try{
          const target=await safe(p,{allowMissing:true});
          assertEditable(await fs.realpath(path.dirname(target)));
          const existing=await fs.lstat(target).catch(()=>null);if(existing)continue;
        }catch{continue;}
      }
      seen.add(p);files.push({path:p,content:f.content,isNew});
    }
    return {summary:typeof result.summary==='string'?result.summary:'Changes prepared.',files};
  }

  @Post('complete') async complete(@Body() b: { before: string; after: string }) {
    if (!apiKey) throw new BadRequestException('Connect an API key in Settings to use completions.');
    if (typeof b.before !== 'string' || typeof b.after !== 'string') throw new BadRequestException('Invalid completion context');
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(30000),
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model, messages: [
          { role: 'system', content: 'Complete the code at the cursor. Return only the exact text to insert, with no markdown or explanation. The user message contains the code before and after the cursor.' },
          { role: 'user', content: 'BEFORE CURSOR:\n' + b.before.slice(-12000) + '\nAFTER CURSOR:\n' + b.after.slice(0, 4000) }
        ]
      })
    });
    if (!response.ok) throw new BadRequestException('AI provider request failed (' + response.status + ')');
    const data = await response.json() as { choices: { message: { content: string } }[] };
    const text = (data.choices[0]?.message?.content || '').replace(/^```[^\n]*\n/, '').replace(/\n```\s*$/, '').slice(0, 4000);
    return { text };
  }

  @Post('chat') async chat(@Body() b: { messages: { role: string; content: string }[]; context?: string }) {
    if (!apiKey) throw new BadRequestException('Connect an API key in Settings to enable AI chat.');
    if (!Array.isArray(b.messages)) throw new BadRequestException('Invalid messages');
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(90000),
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: 'You are a helpful coding assistant inside a desktop code editor. Be clear and practical. When suggesting code, use fenced code blocks. Use the current file context when relevant.\n\nCurrent file context:\n' + (b.context || 'No file open.') },
          ...b.messages.filter((m) => ['user', 'assistant'].includes(m.role) && typeof m.content === 'string').slice(-30).map((m) => ({ role: m.role, content: m.content.slice(0, 20000) }))
        ]
      })
    });
    if (!response.ok) throw new BadRequestException('AI provider request failed (' + response.status + ')');
    const data = await response.json() as { choices: { message: { content: string } }[] };
    return { content: data.choices[0]?.message?.content || '' };
  }
}

@Module({ controllers: [WorkspaceController] }) class AppModule { }

export async function start() {
  await fs.mkdir(root, { recursive: true });
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn'] });
  app.useBodyParser('json', { limit: '1mb' });
  app.enableCors({ origin: ['http://127.0.0.1:3000', 'http://localhost:3000'], methods: ['GET', 'POST'] });
  await app.listen(3001, '127.0.0.1');
  return app;
}
if (process.argv[1] && path.resolve(process.argv[1]) === currentFile) void start();
