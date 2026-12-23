'use client';
import {ArrowRight, Code2, FolderOpen, Keyboard, Layers3, Settings2, Sparkles, Zap} from 'lucide-react';

export default function Welcome({onOpen,onStarter,onSettings,onSearch,connected,aiReady,recent,onRecent}:{onOpen:()=>void;onStarter:()=>void;onSettings:()=>void;onSearch:()=>void;connected:boolean;aiReady:boolean;recent:string[];onRecent:(path:string)=>void}) {
  return <div className="welcome-page"><div className="welcome-inner">
    <div className="hero-art" aria-hidden="true">
      <div className="hero-orbit orbit-one"/><div className="hero-orbit orbit-two"/><div className="hero-orbit orbit-three"/>
      <div className="hero-symbol"><Layers3 size={30}/></div>
      <span className="art-dot dot-one"/><span className="art-dot dot-two"/>
    </div>
    <div className="eyebrow"><span/> AKIS STUDIO</div>
    <h1>Build software, faster.</h1>
    <p className="hero-copy">A local desktop coding workspace with Monaco editing, a real terminal, and AI chat/edit workflows.</p>
    <div className="welcome-actions">
      <button className="primary-action" onClick={onOpen}><FolderOpen size={17}/> Open folder</button>
      <button className="secondary-action" onClick={onStarter}><Code2 size={17}/> Open starter workspace</button>
    </div>

    <div className="welcome-rule"/>
    <div className="welcome-section-title">Start</div>
    <div className="start-list">
      <button onClick={onSearch}><span className="start-icon"><Keyboard size={18}/></span><span><strong>Go to file</strong><small>Search and open files in the current workspace</small></span><kbd>Ctrl P</kbd></button>
      <button onClick={onSettings}><span className="start-icon"><Sparkles size={18}/></span><span><strong>{aiReady?'AI assistant ready':'Configure AI assistant'}</strong><small>{aiReady?'Model and key configured for this session':'Add an OpenAI API key to enable chat, edit, and completions'}</small></span><ArrowRight size={15}/></button>
      <button onClick={onSettings}><span className="start-icon"><Settings2 size={18}/></span><span><strong>Editor settings</strong><small>Adjust font size and workspace preferences</small></span><ArrowRight size={15}/></button>
    </div>

    {recent.length>0 && <><div className="welcome-section-title recent-title">Recent</div>
      <div className="start-list recent-list">{recent.map(p=>{
        const name=p.split(/[\\/]/).filter(Boolean).at(-1)||p;
        return <button key={p} onClick={()=>onRecent(p)}><span className="start-icon"><FolderOpen size={17}/></span><span className="recent-name"><strong>{name}</strong><small title={p}>{p}</small></span><ArrowRight size={15}/></button>;
      })}</div></>}

    <div className="ready-line"><span className={connected?'ready-dot':'offline-dot'}/>{connected?'Local service connected':'Local service offline'}<span className="ready-sep">•</span><Zap size={13}/> {aiReady?'AI ready':'AI not configured'}</div>
  </div></div>;
}
