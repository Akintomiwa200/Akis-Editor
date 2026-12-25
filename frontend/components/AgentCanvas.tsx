'use client';
import {useEffect,useRef,useState} from 'react';
import {ArrowRight, Bot, Check, ChevronDown, ChevronRight, Clock, Columns2, FileCode2, History, Loader2, MessageSquare, Plus, RotateCcw, Square, X} from 'lucide-react';
import AgentActivity,{type AgentStep,type AgentApproval} from './AgentActivity';
import ChatMessage from './ChatMessage';

export type AgentChangedFile = {
  path: string;
  original: string;
  created: boolean;
  diff?: string;
  added?: number;
  removed?: number;
  runId: number;
};
export type AgentRun = {
  id: number;
  prompt: string;
  status: 'running' | 'done' | 'error' | 'stopped';
  startedAt: number;
  durationMs?: number;
  steps: number;
  changed: string[];
  model?: string;
};

type Message={role:'user'|'assistant';content:string};

export default function AgentCanvas({
  messages,prompt,onPromptChange,stepsByMessage,approval,busy,status,progress,plan,model,aiReady,
  runs,selectedRun,onSelectRun,changedFiles,onOpenFile,onRevertFile,
  autoApply,autoRun,onSetAutoApply,onSetAutoRun,onApprove,onSend,onStop,onNewTask,
  contextPaths,useCodebase,onToggleContextIds,onToggleCodebase,onOpenContextPicker,onRemoveContext,
  editorVisible,onToggleEditor,onSwitchMode,onApplyCode,hasFile,onSettings,
}:{
  messages:Message[];
  prompt:string;
  onPromptChange:(v:string)=>void;
  stepsByMessage:Record<number,AgentStep[]>;
  approval:AgentApproval|null;
  busy:boolean;
  status:string;
  progress:{step:number;maxSteps:number};
  plan:string[];
  model:string;
  aiReady:boolean;
  runs:AgentRun[];
  selectedRun:number|null;
  onSelectRun:(id:number|null)=>void;
  changedFiles:AgentChangedFile[];
  onOpenFile:(path:string)=>void;
  onRevertFile:(file:AgentChangedFile)=>void;
  autoApply:boolean;
  autoRun:boolean;
  onSetAutoApply:(v:boolean)=>void;
  onSetAutoRun:(v:boolean)=>void;
  onApprove:(id:string,approved:boolean,scope?:'once'|'kind'|'all')=>void;
  onSend:(text?:string)=>void;
  onStop:()=>void;
  onNewTask:()=>void;
  contextPaths:string[];
  useCodebase:boolean;
  onToggleContextIds:(id:string)=>void;
  onToggleCodebase:()=>void;
  onOpenContextPicker:()=>void;
  onRemoveContext:(path:string)=>void;
  editorVisible:boolean;
  onToggleEditor:()=>void;
  onSwitchMode:(mode:'normal'|'agent')=>void;
  onApplyCode:(code:string)=>void;
  hasFile:boolean;
  onSettings:()=>void;
}){
  const [showRuns,setShowRuns]=useState(false);
  const [showChanges,setShowChanges]=useState(true);
  const [showPlan,setShowPlan]=useState(true);
  const end=useRef<HTMLDivElement>(null);
  useEffect(()=>{end.current?.scrollIntoView({block:'nearest'});},[messages,busy]);

  const activeRun=selectedRun?runs.find(r=>r.id===selectedRun):null;
  const runFiles=activeRun?changedFiles.filter(f=>f.runId===activeRun.id):[];

  return <div className="agent-canvas">
    <div className="agent-canvas-head">
      <div className="agent-head-left">
        <div className="mode-tabs" role="tablist" aria-label="Assistant mode">
          <button role="tab" aria-selected={false} onClick={()=>onSwitchMode('normal')}><MessageSquare size={13}/> Normal</button>
          <button role="tab" aria-selected={true} className="active" onClick={()=>onSwitchMode('agent')}><Bot size={13}/> Agent</button>
        </div>
        <span className="agent-head-title"><Bot size={14}/> Agent workspace</span>
        <span className={'agent-head-status '+(busy?'busy':'')}><i/>{status}</span>
      </div>
      <div className="agent-head-actions">
        <button title="Split with editor" className={editorVisible?'on':''} onClick={onToggleEditor}><Columns2 size={14}/> Editor</button>
        <button title="Agent run history" className={showRuns?'on':''} onClick={()=>setShowRuns(v=>!v)}><History size={14}/> Runs <small>{runs.length}</small></button>
        <button title="New agent task" onClick={onNewTask}><Plus size={14}/> New task</button>
      </div>
    </div>
    <div className="agent-controls">
      <div className="agent-control-status">
        <span className={'agent-dot '+(busy?'busy':'')}/>
        <span title={status}>{status}</span>
        <small>{progress.step}/{progress.maxSteps} steps</small>
        <small className="agent-model" title="Configured AI model">{model}</small>
        {!aiReady&&<button className="tiny-link" onClick={onSettings}>Connect AI</button>}
      </div>
      <div className="agent-perms">
        <label title="Apply file edits directly (when off, each edit asks for approval)"><input type="checkbox" checked={autoApply} onChange={e=>onSetAutoApply(e.target.checked)}/> Auto-apply</label>
        <label title="Run terminal commands without asking (when off, each command asks for approval)"><input type="checkbox" checked={autoRun} onChange={e=>onSetAutoRun(e.target.checked)}/> Auto-run</label>
        <label title="Show agent plan checklist"><input type="checkbox" checked={showPlan} onChange={e=>setShowPlan(e.target.checked)}/> Plan</label>
      </div>
    </div>

    {showRuns && <div className="agent-runs-panel">
      <div className="agent-runs-head"><strong>Run history</strong><button title="Close" onClick={()=>{setShowRuns(false);onSelectRun(null);}}><X size={14}/></button></div>
      <div className="agent-runs-list">
        {runs.length?runs.slice().reverse().map(r=><button key={r.id} className={'agent-run-item '+(selectedRun===r.id?'active':'')} onClick={()=>onSelectRun(selectedRun===r.id?null:r.id)}>
          <span className={'agent-run-state '+r.status}>{r.status==='running'?<Loader2 size={12} className="spin"/>:r.status==='done'?<Check size={12}/>:<X size={12}/>}</span>
          <span className="agent-run-copy"><strong>{r.prompt}</strong><small><Clock size={10}/> {r.durationMs?`${(r.durationMs/1000).toFixed(1)}s`:'running'} · {r.steps} tool calls · {r.changed.length} file{r.changed.length===1?'':'s'} changed</small></span>
        </button>):<div className="side-empty">No agent runs yet.</div>}
      </div>
    </div>}

    {activeRun && <div className="agent-run-banner">
      <History size={13}/><span>Viewing run #{activeRun.id}: {activeRun.prompt}</span>
      <button onClick={()=>onSelectRun(null)}>Back to current</button>
    </div>}

    <div className="chat-body agent-timeline">
      {activeRun ? <div className="agent-run-detail">
        <h3>Run #{activeRun.id}</h3>
        <p>{activeRun.prompt}</p>
        <div className="agent-run-stats"><span>Status: {activeRun.status}</span><span>Tool calls: {activeRun.steps}</span><span>Duration: {activeRun.durationMs?`${(activeRun.durationMs/1000).toFixed(1)}s`:'—'}</span></div>
        <div className="agent-run-files"><strong>Files changed ({runFiles.length})</strong>{runFiles.map(f=><div className="agent-changed-row" key={f.path}><button onClick={()=>onOpenFile(f.path)}><FileCode2 size={13}/>{f.path}</button><small>+{f.added||0} -{f.removed||0}</small></div>)}</div>
      </div> : messages.length===0 ? <div className="welcome-chat agent-welcome">
        <div className="spark-box"><Bot size={26}/></div>
        <h2>What should the agent build?</h2>
        <p>Akis Agent explores your project, edits files, runs commands and verifies changes in real time. Review every diff and approve actions when auto-apply is off.</p>
        <div className="suggestions">
          {['Inspect the project structure and summarize it','Add a unit test file and run the tests','Find and fix issues in the open file','Implement a small feature across files'].map(s=><button key={s} onClick={()=>onSend(s)} disabled={busy}><span>{s}</span><ArrowRight size={15}/></button>)}
        </div>
      </div> : messages.map((m,i)=><div className="chat-entry" key={i}>
        <ChatMessage role={m.role} content={m.content} canApply={hasFile} onApply={onApplyCode}/>
        {m.role==='assistant' && (stepsByMessage[i]?.length || (busy && i===messages.length-1)) && <AgentActivity
          status={i===messages.length-1?status:'Completed'}
          step={i===messages.length-1?progress.step:(stepsByMessage[i]?.length||0)}
          maxSteps={progress.maxSteps}
          steps={stepsByMessage[i]||[]}
          plan={showPlan && i===messages.length-1 ? plan : undefined}
          approval={busy && i===messages.length-1 ? approval : null}
          busy={busy && i===messages.length-1}
          onApprove={onApprove}/>}
      </div>)}
      {busy && <div className="thinking"><span className="thinking-dot"/>Agent working…</div>}
      <div ref={end}/>
    </div>

    {changedFiles.length>0 && <div className="agent-changes-strip">
      <button className="agent-changes-head" onClick={()=>setShowChanges(v=>!v)}>
        {showChanges?<ChevronDown size={13}/>:<ChevronRight size={13}/>}
        <strong>Changes</strong><small>{changedFiles.length}</small>
        <span>Review, open or revert files modified by the agent</span>
      </button>
      {showChanges && <div className="agent-changes-list">{changedFiles.slice().reverse().map((f,i)=><div className="agent-changed-row" key={f.path+'-'+i}>
        <button className="agent-changed-open" title={'Open '+f.path} onClick={()=>onOpenFile(f.path)}><FileCode2 size={13}/><span>{f.path}</span>{f.created&&<em>new</em>}</button>
        <span className="agent-changed-stat"><i className="add">+{f.added||0}</i><i className="del">-{f.removed||0}</i></span>
        <button className="agent-changed-revert" title="Revert this file to its state before the agent edited it" onClick={()=>onRevertFile(f)}><RotateCcw size={12}/> Revert</button>
      </div>)}</div>}
    </div>}

    <div className="composer agent-composer">
      <div className="context-tools">
        <button onClick={onOpenContextPicker}>+ Add context</button>
        <button className={useCodebase?'context-enabled':''} onClick={onToggleCodebase}>Codebase {useCodebase?'on':'off'}</button>
        {contextPaths.map(p=><span className="context-chip" key={p}>{p.split('/').at(-1)}<button title="Remove context" onClick={()=>onRemoveContext(p)}><X size={12}/></button></span>)}
      </div>
      <div className="input-box">
        <textarea aria-label="Ask AI assistant" placeholder="Describe a task — the agent will inspect, edit and verify..." value={prompt} onChange={e=>onPromptChange(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();if(!busy)onSend();}}}/>
        <div className="input-foot">
          <span className="context"><Bot size={13}/> Agent · {autoApply?'auto-apply':'confirm edits'} · {autoRun?'auto-run':'confirm commands'}</span>
          <div className="composer-actions">
            <span className="composer-meta">{model}</span>
            <button className="send" disabled={!busy&&!prompt.trim()} title={busy?'Stop response':'Send message'} onClick={()=>busy?onStop():onSend()}>{busy?<Square size={14}/>:<ArrowRight size={16}/>}</button>
          </div>
        </div>
      </div>
      <div className="hint">Enter to send · Shift+Enter for newline · Ctrl+Shift+A mode · Ctrl+` terminal</div>
    </div>
  </div>;
}

export function applyAgentEventFile(runId:number,event:{path?:string;original?:string;created?:boolean;diff?:string;added?:number;removed?:number},files:AgentChangedFile[]):AgentChangedFile[]{
  if(!event.path)return files;
  const existing=files.findIndex(f=>f.path===event.path&&f.runId===runId);
  const next:AgentChangedFile={path:event.path,original:event.original||'',created:!!event.created,diff:event.diff,added:event.added,removed:event.removed,runId};
  if(existing>=0)return files.map((f,i)=>i===existing?next:f);
  return [...files,next];
}
