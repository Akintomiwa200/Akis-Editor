'use client';
import {Clipboard, FileCode2, Check} from 'lucide-react';
import {useMemo, useState} from 'react';

type Part = {type:'text'|'code'; content:string; lang?:string};

function CodeBlock({code,lang,canApply,onApply}:{code:string;lang:string;canApply:boolean;onApply:(code:string)=>void}){
  const [copied,setCopied]=useState(false);
  async function copy(){
    try{await navigator.clipboard.writeText(code); setCopied(true); setTimeout(()=>setCopied(false),1200);}catch{}
  }
  return <div className="chat-code">
    <div className="chat-code-head"><span>{lang||'code'}</span><button title="Copy code" onClick={()=>void copy()}><span className="copy-btn">{copied?<><Check size={13}/> Copied</>:<><Clipboard size={13}/> Copy</>}</span></button></div>
    <pre><code>{code}</code></pre>
    {canApply && <button className="apply-code" onClick={()=>onApply(code)}><FileCode2 size={14}/> Replace current file</button>}
  </div>;
}

export default function ChatMessage({role,content,canApply,onApply}:{role:'user'|'assistant';content:string;canApply:boolean;onApply:(code:string)=>void}){
  const parts=useMemo<Part[]>(()=>{
    if(role!=='assistant') return [{type:'text',content}];
    const out:Part[]=[];
    const re=/```([^\n`]*)\n([\s\S]*?)```/g;
    let last=0; let m:RegExpExecArray|null;
    while((m=re.exec(content))){
      if(m.index>last) out.push({type:'text',content:content.slice(last,m.index)});
      out.push({type:'code',lang:(m[1]||'').trim(),content:m[2].replace(/\n$/,'')});
      last=re.lastIndex;
    }
    if(last<content.length) out.push({type:'text',content:content.slice(last)});
    return out.length?out:[{type:'text',content}];
  },[content,role]);

  return <div className={'message '+role}>
    <div className="message-label">{role==='user'?'You':'Akis AI'}</div>
    <div className="message-content">
      {parts.map((part,i)=> part.type==='code'
        ? <CodeBlock key={i} code={part.content} lang={part.lang||''} canApply={canApply} onApply={onApply}/>
        : <div key={i} className="message-text">{part.content}</div>)}
    </div>
  </div>;
}
