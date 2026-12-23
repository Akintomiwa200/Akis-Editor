'use client';
import {useEffect,useRef,useState} from 'react';
import {Square, Trash2, Terminal} from 'lucide-react';
export default function TerminalPanel({cwd}:{cwd:string}){
 const [command,setCommand]=useState(''),[output,setOutput]=useState(''),[running,setRunning]=useState(false);
 const end=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!window.desktop)return;
  return window.desktop.onTerminalData(e=>{
   if(e.text)setOutput(o=>(o+e.text).slice(-150000));
   if(e.done){setRunning(false);setOutput(o=>o+'\n[Process exited'+(e.exitCode==null?'':': '+e.exitCode)+']\n');}
  });
 },[]);
 useEffect(()=>{end.current?.scrollIntoView({block:'nearest'});},[output]);
 async function run(){
  const cmd=command.trim();if(!cmd||running)return;
  setCommand('');
  if(cmd==='clear'||cmd==='cls'){setOutput('');return;}
  setOutput(o=>(o+'$ '+cmd+'\n').slice(-150000));
  if(!window.desktop){setOutput(o=>o+'Terminal is available in the desktop app.\n');return;}
  setRunning(true);
  try{const r=await window.desktop.startTerminal(cmd,cwd);if(!r.ok){setRunning(false);setOutput(o=>o+(r.error||'Could not start command')+'\n');}}
  catch(e){setRunning(false);setOutput(o=>o+String(e)+'\n');}
 }
 return <div className="terminal-panel">
  <div className="terminal-tools"><span><Terminal size={13}/> {cwd||'Workspace terminal'}</span><div>{running&&<button title="Stop command" onClick={()=>void window.desktop?.stopTerminal()}><Square size={13}/> Stop</button>}<button title="Clear output" onClick={()=>setOutput('')}><Trash2 size={13}/></button></div></div>
  <div className="terminal-output">{output||'Enter a command to run in your workspace.'}<div ref={end}/></div>
  <form className="terminal-input" onSubmit={e=>{e.preventDefault();void run();}}><span>›</span><input aria-label="Terminal command" placeholder={running?'Command running…':'Enter command'} value={command} disabled={running||!cwd||!window.desktop} onChange={e=>setCommand(e.target.value)}/><button type="submit" disabled={running||!command.trim()||!window.desktop}>Run</button></form>
 </div>
}
