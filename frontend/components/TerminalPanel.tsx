'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {ChevronDown,Maximize2,Minimize2,Plus,Square,SquareTerminal,Trash2,X} from 'lucide-react';
import {Terminal} from '@xterm/xterm';
import {FitAddon} from '@xterm/addon-fit';
import {WebLinksAddon} from '@xterm/addon-web-links';

type Tab={id:string;title:string;shell:string;exited?:boolean};
type TermInstance={terminal:Terminal;fit:FitAddon};

function cleanTitle(title:string){
  const clean=title.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g,'').trim();
  if(!clean)return '';
  if(clean.includes('/')){
    const part=clean.split('/').filter(Boolean).at(-1);
    if(part)return part.slice(0,32);
  }
  return clean.slice(0,28);
}

export default function TerminalPanel({cwd,maximized,onToggleMaximize}:{cwd:string;maximized?:boolean;onToggleMaximize?:()=>void}){
  const [mounted,setMounted]=useState(false);
  const [tabs,setTabs]=useState<Tab[]>([]);
  const [activeId,setActiveId]=useState('');
  const [shells,setShells]=useState<{id:string;label:string}[]>([]);
  const [shellMenu,setShellMenu]=useState(false);
  const [error,setError]=useState('');
  const terms=useRef(new Map<string,TermInstance>());
  const surfaces=useRef(new Map<string,HTMLDivElement>());
  const pending=useRef(new Map<string,string[]>());
  const activeRef=useRef(activeId);activeRef.current=activeId;
  const cwdRef=useRef(cwd);cwdRef.current=cwd;
  const creating=useRef(false);
  const desktop=mounted?window.desktop:undefined;

  const mountTerminal=useCallback((tab:Tab)=>{
    if(!desktop||terms.current.has(tab.id))return;
    const el=surfaces.current.get(tab.id);
    if(!el)return;
    const terminal=new Terminal({
      fontFamily:'Consolas, "Cascadia Mono", "DejaVu Sans Mono", monospace',
      fontSize:12,
      lineHeight:1.25,
      cursorBlink:true,
      cursorStyle:'bar',
      scrollback:6000,
      allowProposedApi:true,
      allowTransparency:false,
      theme:{
        background:'#0f1115',
        foreground:'#d5d8e0',
        cursor:'#e6d38a',
        cursorAccent:'#0f1115',
        selectionBackground:'#3f4d6b',
        black:'#1a1c22',red:'#e06c75',green:'#7fd18b',yellow:'#e5c07b',
        blue:'#7db4e8',magenta:'#c792ea',cyan:'#6fd3d0',white:'#d5d8e0',
        brightBlack:'#5e6472',brightRed:'#ff7b86',brightGreen:'#9ce6a6',brightYellow:'#f6d98a',
        brightBlue:'#9cd0ff',brightMagenta:'#dfaff8',brightCyan:'#93ebe8',brightWhite:'#f5f6f8',
      },
    });
    const fit=new FitAddon();
    terminal.loadAddon(fit);
    terminal.loadAddon(new WebLinksAddon());
    terminal.open(el);
    try{fit.fit();}catch{}
    void desktop.resizeTerminal(tab.id,terminal.cols,terminal.rows);
    terminal.onData(data=>{void desktop.sendTerminalInput(tab.id,data);});
    terminal.onTitleChange(title=>{
      const next=cleanTitle(title);
      if(next)setTabs(list=>list.map(t=>t.id===tab.id?{...t,title:next}:t));
    });
    terms.current.set(tab.id,{terminal,fit});
    const queued=pending.current.get(tab.id);
    if(queued?.length){terminal.write(queued.join(''));pending.current.delete(tab.id);}
  },[desktop]);

  const createTab=useCallback(async(shell?:string)=>{
    if(!desktop||!cwdRef.current||creating.current)return;
    creating.current=true;setError('');
    try{
      const current=activeRef.current?terms.current.get(activeRef.current):null;
      const r=await desktop.createTerminal({
        cwd:cwdRef.current,
        shell,
        cols:current?.terminal.cols||90,
        rows:current?.terminal.rows||24,
      });
      if(!r.ok||!r.id)throw Error(r.error||'Could not start terminal');
      if(r.availableShells)setShells(r.availableShells);
      const title=r.label||'Terminal';
      setTabs(list=>[...list,{id:r.id!,title,shell:r.shell||shell||'default'}]);
      setActiveId(r.id);
    }catch(e:any){setError(e?.message||String(e));}
    finally{creating.current=false;}
  },[desktop]);

  const disposeTerminal=useCallback((id:string)=>{
    const entry=terms.current.get(id);
    if(entry){entry.terminal.dispose();terms.current.delete(id);}
    pending.current.delete(id);
  },[]);

  const closeTab=useCallback(async(id:string)=>{
    if(desktop)await desktop.closeTerminal(id);
    disposeTerminal(id);
    setTabs(list=>{
      const next=list.filter(t=>t.id!==id);
      if(activeRef.current===id)setActiveId(next.at(-1)?.id||'');
      return next;
    });
  },[desktop,disposeTerminal]);

  const killAll=useCallback(async()=>{
    if(desktop)await desktop.closeAllTerminals();
    for(const id of [...terms.current.keys()])disposeTerminal(id);
    pending.current.clear();
    setTabs([]);setActiveId('');
  },[desktop,disposeTerminal]);

  useEffect(()=>{setMounted(true);},[]);

  useEffect(()=>{
    if(!desktop)return;
    void desktop.terminalShells().then(setShells).catch(()=>{});
    return desktop.onTerminalData(({id,text})=>{
      if(!text)return;
      const entry=terms.current.get(id);
      if(entry)entry.terminal.write(text);
      else pending.current.set(id,[...(pending.current.get(id)||[]),text].slice(-24));
    });
  },[desktop]);

  useEffect(()=>{
    if(!desktop)return;
    return desktop.onTerminalExit(({id,exitCode})=>{
      setTabs(list=>list.map(t=>t.id===id?{...t,exited:true}:t));
      const entry=terms.current.get(id);
      if(entry)entry.terminal.write(`\r\n\x1b[33m[Process exited with code ${exitCode}]\x1b[0m\r\n`);
    });
  },[desktop]);

  useEffect(()=>{
    const onAgent=(e:Event)=>{
      const text=(e as CustomEvent<{text?:string}>).detail?.text;
      if(!text)return;
      const id=activeRef.current;
      if(!id)return;
      const entry=terms.current.get(id);
      const normalized=text.replace(/\r?\n/g,'\r\n');
      if(entry)entry.terminal.write(normalized);
      else pending.current.set(id,[...(pending.current.get(id)||[]),normalized].slice(-24));
    };
    window.addEventListener('akis-terminal',onAgent);
    return()=>window.removeEventListener('akis-terminal',onAgent);
  },[]);

  useEffect(()=>{
    const tab=tabs.find(t=>t.id===activeId);
    if(tab)mountTerminal(tab);
  },[tabs,activeId,mountTerminal]);

  useEffect(()=>{
    const el=surfaces.current.get(activeId);
    if(!el||!desktop)return;
    const entry=terms.current.get(activeId);
    const resize=()=>{
      if(!entry)return;
      try{
        entry.fit.fit();
        void desktop.resizeTerminal(activeId,entry.terminal.cols,entry.terminal.rows);
      }catch{}
    };
    const timer=setTimeout(resize,30);
    const observer=new ResizeObserver(resize);
    observer.observe(el);
    return()=>{clearTimeout(timer);observer.disconnect();};
  },[activeId,tabs,desktop]);

  useEffect(()=>{
    if(!cwd||!desktop)return;
    const key=cwd;
    if(cwdRef.current!==key)return;
    void killAll().then(()=>createTab());
    // Recreate terminals only when the workspace directory changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[cwd,desktop]);

  useEffect(()=>{
    const onNew=()=>{void createTab();};
    window.addEventListener('akis-terminal-new',onNew);
    return()=>window.removeEventListener('akis-terminal-new',onNew);
  },[createTab]);

  function clear(){
    terms.current.get(activeId)?.terminal.clear();
  }

  return <div className="terminal-panel">
    <div className="terminal-tabs-bar">
      <div className="terminal-tabs">
        {tabs.map((tab,i)=><div className={'terminal-tab '+(activeId===tab.id?'active':'')+(tab.exited?' exited':'')} key={tab.id} onClick={()=>setActiveId(tab.id)} title={tab.title}>
          <SquareTerminal size={13}/>
          <span>{tab.title}{tabs.filter(t=>t.title===tab.title).length>1?` (${tabs.slice(0,i+1).filter(t=>t.title===tab.title).length})`:''}</span>
          <button title="Kill terminal" onClick={e=>{e.stopPropagation();void closeTab(tab.id);}}><X size={12}/></button>
        </div>)}
      </div>
      <div className="terminal-actions">
        {shells.length>1 && <div className="terminal-shell-anchor">
          <button title="Launch shell profile" aria-label="Launch shell profile" onClick={()=>setShellMenu(v=>!v)}><ChevronDown size={13}/></button>
          {shellMenu && <div className="terminal-shell-menu">{shells.map(s=><button key={s.id} onClick={()=>{setShellMenu(false);void createTab(s.id);}}>{s.label}</button>)}</div>}
        </div>}
        <button title="New terminal (Ctrl+Shift+`)" aria-label="New terminal" onClick={()=>void createTab()}><Plus size={14}/></button>
        <button title="Clear terminal" aria-label="Clear terminal" onClick={clear}><Trash2 size={13}/></button>
        <button title="Kill all terminals" aria-label="Kill all terminals" onClick={()=>void killAll()}><Square size={11}/></button>
        {onToggleMaximize && <button title={maximized?'Restore panel':'Maximize panel'} aria-label="Toggle terminal size" onClick={onToggleMaximize}>{maximized?<Minimize2 size={13}/>:<Maximize2 size={13}/>}</button>}
      </div>
    </div>
    {error && <div className="terminal-error">{error}</div>}
    <div className="terminal-surfaces">
      {tabs.map(tab=><div key={tab.id} className="terminal-surface" hidden={activeId!==tab.id} ref={el=>{if(el)surfaces.current.set(tab.id,el);else surfaces.current.delete(tab.id);}}/>)}
      {mounted && !desktop && <div className="terminal-note">Interactive Git Bash terminal is available in the Electron desktop app. Open the desktop window to run commands.</div>}
      {mounted && desktop && !tabs.length && !error && <div className="terminal-empty"><span>No terminals open</span><button className="secondary-action" onClick={()=>void createTab()}><Plus size={13}/> New terminal</button></div>}
    </div>
  </div>;
}
