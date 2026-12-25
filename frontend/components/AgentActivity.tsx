'use client';
import {Bot, Check, ChevronRight, CircleAlert, Clock, FilePenLine, FileText, FolderTree, GitBranch, Loader2, Search, Terminal, X} from 'lucide-react';
import type {AgentEvent} from '../lib/agent-stream';

export type AgentStep = {
  id: string;
  name: string;
  status: 'running' | 'done' | 'error';
  input?: Record<string, unknown>;
  output?: string;
  durationMs?: number;
  diff?: string;
  added?: number;
  removed?: number;
  created?: boolean;
  command?: string;
};

export type AgentApproval = {
  id: string;
  title: string;
  detail: string;
  kind?: 'edit' | 'command';
  path?: string;
  command?: string;
  diff?: string;
  added?: number;
  removed?: number;
  created?: boolean;
};

function ToolIcon({name}:{name:string}) {
  if (name === 'list_files') return <FolderTree size={14}/>;
  if (name === 'read_file') return <FileText size={14}/>;
  if (name === 'search_files') return <Search size={14}/>;
  if (name === 'edit_file') return <FilePenLine size={14}/>;
  if (name === 'git_status') return <GitBranch size={14}/>;
  return <Terminal size={14}/>;
}

export function label(step:AgentStep) {
  const input = step.input || {};
  switch (step.name) {
    case 'list_files': return 'List workspace files';
    case 'read_file': return `Read ${String(input.path || 'file')}`;
    case 'search_files': return `Search: ${String(input.query || '').slice(0, 80)}`;
    case 'git_status': return 'Check Git status';
    case 'edit_file': return `${input.path ? (step.created ? 'Create ' : 'Edit ') : 'Create '}${String(input.path || 'file')}`;
    case 'run_command': return `Run: ${String(input.command || '').slice(0, 120)}`;
    default: return step.name;
  }
}

function DiffPreview({diff,added=0,removed=0}:{diff?:string;added?:number;removed?:number}){
  if(!diff)return null;
  return <div className="agent-diff"><div className="agent-diff-head">Diff <span className="add">+{added}</span> <span className="del">-{removed}</span></div><pre>{diff.split('\n').slice(0,60).map((line,i)=><span className={line.startsWith('+')?'add':line.startsWith('-')?'del':''} key={i}>{line}{'\n'}</span>)}</pre></div>;
}

export default function AgentActivity({
  status,
  step,
  maxSteps,
  steps,
  approval,
  busy,
  plan,
  onApprove,
}:{
  status:string;
  step:number;
  maxSteps:number;
  steps:AgentStep[];
  approval:AgentApproval|null;
  busy:boolean;
  plan?:string[];
  onApprove:(id:string,approved:boolean,scope?:'once'|'kind'|'all')=>void;
}) {
  const phase=status.toLowerCase();
  const doneCount=steps.filter(s=>s.status==='done').length;
  return <div className="agent-activity">
    <div className="agent-activity-head">
      <span className="agent-badge"><Bot size={13}/> Agent</span>
      <span className="agent-status">{status || (busy ? 'Working...' : 'Ready')}</span>
      <span className="agent-progress">{step}/{maxSteps}</span>
    </div>
    {plan && plan.length>0 && <div className="agent-plan">
      {plan.map((item,i)=>{
        const complete=phase.includes('done') || (phase.includes('verif')&&i<plan.length-1) || (doneCount>0&&i===0);
        const active=busy&&!complete&&((phase.includes('edit')&&i===1)||(phase.includes('read')&&i===0)||(phase.includes('verif')&&i===plan.length-2)||(i===0&&doneCount===0));
        return <div className={'agent-plan-item '+(complete?'done':active?'active':'')} key={i}>
          <span className="agent-plan-check">{complete?<Check size={12}/>:active?<Loader2 size={12} className="spin"/>:<i/>}</span>
          <span>{item}</span>
        </div>;
      })}
    </div>}
    {steps.length > 0 && <div className="agent-steps">
      {steps.map(s => <div className={'agent-step '+s.status} key={s.id}>
        <span className="agent-step-icon">
          {s.status === 'running' ? <Loader2 size={13} className="spin"/> : s.status === 'error' ? <CircleAlert size={13}/> : <ToolIcon name={s.name}/>}
        </span>
        <span className="agent-step-label" title={label(s)}>{label(s)}</span>
        {s.durationMs!==undefined && s.status!=='running' && <span className="agent-step-time"><Clock size={11}/>{(s.durationMs/1000).toFixed(1)}s</span>}
        {s.status === 'done' && <Check size={12} className="agent-step-check"/>}
        {s.status === 'error' && <X size={12} className="agent-step-error"/>}
        {s.name==='edit_file' && <DiffPreview diff={s.diff} added={s.added} removed={s.removed}/>}
        {s.name==='run_command' && s.command && <div className="agent-command"><pre>{s.command}</pre></div>}
        {s.output && s.status !== 'running' && <details className="agent-step-output"><summary><ChevronRight size={12}/> Output</summary><pre>{s.output.slice(0, 6000)}</pre></details>}
      </div>)}
    </div>}
    {approval && <div className="agent-approval" role="dialog" aria-label={approval.title}>
      <div className="agent-approval-head"><CircleAlert size={14}/><strong>{approval.title}</strong><span className="agent-approval-kind">{approval.kind==='command'?'Terminal':'File edit'}</span></div>
      {approval.path && <div className="agent-approval-path">{approval.path}{approval.created?' · new file':''}</div>}
      {approval.command && <pre className="agent-approval-detail">{approval.command}</pre>}
      {approval.kind==='edit' && <DiffPreview diff={approval.diff} added={approval.added} removed={approval.removed}/>}
      {!approval.command && !approval.diff && <pre className="agent-approval-detail">{approval.detail.slice(0, 6000)}</pre>}
      <div className="agent-approval-actions">
        <button onClick={()=>onApprove(approval.id,false)}>Deny</button>
        <button title="Allow this action and all future actions of this type" onClick={()=>onApprove(approval.id,true,'kind')}>Allow all {approval.kind==='command'?'commands':'edits'}</button>
        <button className="primary-action small-primary" onClick={()=>onApprove(approval.id,true)}><Check size={13}/> Allow</button>
      </div>
    </div>}
  </div>;
}

export function applyAgentEventStep(steps:AgentStep[],event:AgentEvent):AgentStep[] {
  if (event.type !== 'tool' || !event.id || !event.name) return steps;
  const existing = steps.findIndex(s => s.id === event.id);
  const next:AgentStep = {
    id: event.id,
    name: event.name,
    status: event.status || 'done',
    input: event.input,
    output: event.output || '',
    durationMs: event.durationMs,
    diff: event.diff,
    added: event.added,
    removed: event.removed,
    created: event.created,
    command: typeof event.input?.command === 'string' ? event.input.command : event.command,
  };
  if (existing >= 0) return steps.map((s,i)=>i===existing?{...s,...next}:s);
  return [...steps,next];
}
