'use client';
import {useEffect,useState} from 'react';
import {FolderOpen, Play, SquareTerminal} from 'lucide-react';

async function read(path:string){
  const r=await fetch('http://127.0.0.1:3001/read',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path})});
  if(!r.ok)return null;
  return (await r.json()).content as string;
}

export default function RunView({cwd,hasPnpm,onOpenFile,onTerminal}:{cwd:string;hasPnpm:boolean;onOpenFile:(path:string)=>void;onTerminal:()=>void}){
  const [scripts,setScripts]=useState<[string,string][]>([]);
  const [error,setError]=useState('');
  const [running,setRunning]=useState('');

  useEffect(()=>{
    let active=true;
    void read('package.json').then(text=>{
      if(!active||!text)return;
      try{
        const parsed=JSON.parse(text);
        const s=parsed?.scripts;
        if(s&&typeof s==='object'){
          const entries:(typeof scripts)=[];
          for(const [k,v] of Object.entries(s))if(typeof k==='string'&&typeof v==='string')entries.push([k,v]);
          setScripts(entries.slice(0,40));
        }
      }catch{setError('Could not parse package.json');}
    }).catch(()=>{});
    return()=>{active=false;};
  },[cwd]);

  async function runScript(name:string){
    const desktop=window.desktop;
    setRunning(name);
    try{
      if(!desktop){onTerminal();setError('Interactive scripts run in the Electron desktop app.');return;}
      const r=await desktop.createTerminal({cwd});
      if(!r.ok||!r.id)throw Error(r.error||'Could not start terminal');
      await desktop.sendTerminalInput(r.id,(hasPnpm?'pnpm':'npm')+' run '+name+'\r');
      window.dispatchEvent(new Event('akis-terminal'));
      setError('');
    }catch(e:any){setError(e?.message||String(e));}
    finally{setRunning('');}
  }

  return <div className="side-view run-view">
    <div className="view-title"><span>RUN AND DEBUG</span></div>
    <div className="run-section">
      <div className="run-head"><span>WORKSPACE SCRIPTS</span><button title="Open terminal" onClick={onTerminal}><SquareTerminal size={13}/></button></div>
      {scripts.length?scripts.map(([name,cmd])=><button className="run-script" key={name} disabled={!!running} onClick={()=>void runScript(name)} title={`${hasPnpm?'pnpm':'npm'} run ${name} — ${cmd}`}>
        <Play size={13}/><span className="run-script-name">{name}</span><small>{cmd}</small>
      </button>):<div className="side-empty"><Play size={22}/><p>No npm scripts found</p><small>Add a scripts section in package.json to run tasks here.</small></div>}
      {error&&<div className="git-notice error">{error}</div>}
    </div>
    <div className="run-section">
      <div className="run-head"><span>WORKSPACE FILES</span></div>
      {['package.json','tsconfig.json','next.config.ts','README.md'].map(p=><button className="run-file" key={p} onClick={()=>onOpenFile(p)}><FolderOpen size={13}/>{p}</button>)}
    </div>
  </div>;
}
