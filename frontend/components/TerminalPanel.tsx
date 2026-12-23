'use client';
import {useEffect,useRef,useState} from 'react';
import {Square, Trash2, Terminal, Play} from 'lucide-react';

export default function TerminalPanel({cwd}:{cwd:string}){
  const [command,setCommand]=useState('');
  const [output,setOutput]=useState('');
  const [running,setRunning]=useState(false);
  const [mounted,setMounted]=useState(false);
  const end=useRef<HTMLDivElement>(null);

  useEffect(()=>{setMounted(true);},[]);
  const desktop = mounted ? window.desktop : undefined;

  useEffect(()=>{
    if(!desktop) return;
    return desktop.onTerminalData(e=>{
      if(e.text) setOutput(o=>(o+e.text).slice(-200000));
      if(e.done){setRunning(false); setOutput(o=>o+`\n[exit ${e.exitCode ?? 'unknown'}]\n`);}
    });
  },[desktop]);
  useEffect(()=>{end.current?.scrollIntoView({block:'nearest'});},[output]);

  async function run(){
    const cmd=command.trim(); if(!cmd||running) return;
    if(cmd==='clear'||cmd==='cls'){setOutput(''); setCommand(''); return;}
    setOutput(o=>(o+`$ ${cmd}\n`).slice(-200000));
    setCommand('');
    if(!desktop){setOutput(o=>o+'Terminal is available in the desktop app.\n'); return;}
    setRunning(true);
    try{
      const r=await desktop.startTerminal(cmd,cwd);
      if(!r.ok){setRunning(false); setOutput(o=>o+(r.error||'Could not start command')+'\n');}
    }catch(e:any){setRunning(false); setOutput(o=>o+String(e?.message||e)+'\n');}
  }

  return <div className="terminal-panel">
    <div className="terminal-tools">
      <span><Terminal size={13}/> <span className="term-cwd" title={cwd}>{cwd||'No workspace selected'}</span></span>
      <div className="terminal-tool-actions">
        {running && <button title="Stop command" onClick={()=>void desktop?.stopTerminal()}><Square size={12}/> Stop</button>}
        <button title="Clear output" onClick={()=>setOutput('')}><Trash2 size={12}/> Clear</button>
      </div>
    </div>
    <div className="terminal-output" aria-label="Terminal output">{output || 'Run commands in your workspace. Examples: pnpm install, pnpm run dev, node --version\nNote: interactive programs are not supported in this terminal.'}<div ref={end}/></div>
    <form className="terminal-input" onSubmit={e=>{e.preventDefault(); void run();}}>
      <span className="term-prompt">$</span>
      <input aria-label="Terminal command" placeholder={running?'Command running...':'Run a command in the workspace'} value={command} disabled={running||!cwd||!desktop} onChange={e=>setCommand(e.target.value)}/>
      <button type="submit" disabled={running||!command.trim()||!desktop}><Play size={12}/> Run</button>
    </form>
    {mounted && !desktop && <div className="terminal-note">Desktop shell not detected. Terminal commands require the Electron app.</div>}
  </div>;
}
