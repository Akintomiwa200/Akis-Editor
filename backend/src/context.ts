import * as fs from 'node:fs/promises';
import * as path from 'node:path';
const extensions=new Set(['.ts','.tsx','.js','.jsx','.mjs','.cjs','.json','.css','.scss','.html','.md','.py','.go','.rs','.java','.sql','.yaml','.yml','.vue','.svelte','.cs','.php']);
export async function searchContext(root:string,query:string){
 const words=Array.from(new Set((query.toLowerCase().match(/[a-z][a-z0-9_]{2,}/g)||[]).filter(w=>!['the','and','for','this','that','with','where','what','how','does','from','file','code','please','can','you','are','into','use'].includes(w)))).slice(0,16);
 if(!words.length)return {files:[],scanned:0};
 let scanned=0,bytes=0;
 const hits:{path:string;content:string;score:number}[]=[];
 async function walk(dir:string,depth:number):Promise<void>{
  if(depth>8||scanned>=1500||bytes>=16000000)return;
  const entries=await fs.readdir(dir,{withFileTypes:true}).catch(()=>[]);
  for(const e of entries){
   if(scanned>=1500||bytes>=16000000)break;
   if(e.name.startsWith('.')||e.isSymbolicLink()||['node_modules','dist','out','build','coverage','vendor'].includes(e.name))continue;
   const full=path.join(dir,e.name);
   if(e.isDirectory()){await walk(full,depth+1);continue;}
   if(!e.isFile()||!extensions.has(path.extname(e.name).toLowerCase())||/^(pnpm-lock|package-lock|yarn\.lock)/i.test(e.name))continue;
   scanned++;
   const stat=await fs.stat(full).catch(()=>null);if(!stat||stat.size>64000)continue;
   bytes+=stat.size;
   const content=await fs.readFile(full,'utf8').catch(()=>'');
   const relative=path.relative(root,full).replaceAll('\\','/'),lower=content.toLowerCase(),name=relative.toLowerCase();
   let score=0,first=-1;
   for(const w of words){if(name.includes(w))score+=8;const at=lower.indexOf(w);if(at>=0){score+=2;if(first<0||at<first)first=at;}}
   if(score){const start=Math.max(0,first-1200);hits.push({path:relative,content:content.slice(start,start+6000),score});}
  }
 }
 await walk(root,0);
 return {files:hits.sort((a,b)=>b.score-a.score).slice(0,6).map(({path,content})=>({path,content})),scanned};
}
