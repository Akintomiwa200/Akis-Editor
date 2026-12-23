'use client';
import {ArrowRight, BookOpen, Code2, FolderOpen, Keyboard, Layers3, Sparkles, Terminal, Zap} from 'lucide-react';
export default function Welcome({onOpen,onStarter,onSettings,onSearch,connected,aiReady,recent,onRecent}:{onOpen:()=>void;onStarter:()=>void;onSettings:()=>void;onSearch:()=>void;connected:boolean;aiReady:boolean;recent:string[];onRecent:(path:string)=>void}) {
 return <div className="welcome-page"><div className="welcome-inner">
  <div className="hero-art" aria-hidden="true"><div className="hero-orbit orbit-one"/><div className="hero-orbit orbit-two"/><div className="hero-orbit orbit-three"/><div className="hero-symbol"><Layers3 size={30}/></div><span className="art-dot dot-one"/><span className="art-dot dot-two"/></div>
  <div className="eyebrow"><span/> AKIS STUDIO</div>
  <h1>Your coding workspace</h1>
  <p className="hero-copy">Explore your project, edit code, and work with your AI assistant in one place.</p>
  <div className="welcome-actions"><button className="primary-action" onClick={onOpen}><FolderOpen size={17}/> Open folder</button><button className="secondary-action" onClick={onStarter}><Code2 size={17}/> Explore starter</button></div>
  <div className="welcome-rule"/>
  <div className="welcome-section-title">Get started</div>
  <div className="start-list">
   <button onClick={onSearch}><span className="start-icon"><Keyboard size={18}/></span><span><strong>Find a file</strong><small>Jump to any file in your workspace</small></span><kbd>Ctrl P</kbd></button>
   <button onClick={onSettings}><span className="start-icon"><Sparkles size={18}/></span><span><strong>Configure AI assistant</strong><small>{aiReady?'API key configured':'Set up your model and API key'}</small></span><ArrowRight size={15}/></button>
  </div>
  {recent.length>0&&<><div className="welcome-section-title recent-title">Recent workspaces</div><div className="start-list">{recent.map(p=><button key={p} onClick={()=>onRecent(p)}><span className="start-icon"><FolderOpen size={17}/></span><span className="recent-name"><strong>{p.split(/[\\/]/).filter(Boolean).at(-1)}</strong><small title={p}>{p}</small></span><ArrowRight size={15}/></button>)}</div></>}
  <div className="ready-line"><span className={connected?'ready-dot':'offline-dot'}/>{connected?'Local service connected':'Waiting for local service'}<span className="ready-sep">·</span><Zap size={13}/> Desktop workspace</div>
 </div></div>
}
