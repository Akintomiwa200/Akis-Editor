'use client';
import {Clipboard, FileCode2} from 'lucide-react';
import {useState} from 'react';
export default function ChatMessage({role,content,canApply,onApply}:{role:'user'|'assistant';content:string;canApply:boolean;onApply:(code:string)=>void}){
 const [copied,setCopied]=useState(false);
 const parts=role==='assistant'?content.split(/(```[^\n]*\n[\s\S]*?```)/g):[content];
 return <div className={'message '+role}><div className="message-label">{role==='user'?'You':'Assistant'}</div>
  {parts.map((part,i)=>{
   if(role==='assistant' && part.startsWith('```')){
    const newline=part.indexOf('\n');const language=part.slice(3,newline).trim()||'Code';const code=part.slice(newline+1,-3).replace(/\n$/,'');
    return <div className="chat-code" key={i}><div className="chat-code-head"><span>{language}</span><button title="Copy code" onClick={()=>{void navigator.clipboard.writeText(code).then(()=>{setCopied(true);setTimeout(()=>setCopied(false),1500);}).catch(()=>{});}}><Clipboard size={13}/> {copied?'Copied':'Copy'}</button></div><pre>{code}</pre>{canApply&&<button className="apply-code" onClick={()=>onApply(code)}><FileCode2 size={14}/> Replace current file</button>}</div>;
   }
   return <div key={i}>{part}</div>;
  })}
 </div>;
}
