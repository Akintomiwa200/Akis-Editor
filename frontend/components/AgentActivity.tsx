'use client';
import {Bot, Check, ChevronRight, CircleAlert, FilePenLine, FileText, FolderTree, Loader2, Search, Terminal, X} from 'lucide-react';
import type {AgentEvent} from '../lib/agent-stream';

export type AgentStep = {
  id: string;
  name: string;
  status: 'running' | 'done' | 'error';
  input?: Record<string, unknown>;
  output?: string;
};

export type AgentApproval = {
  id: string;
  title: string;
  detail: string;
};

function ToolIcon({name}:{name:string}) {
  if (name === 'list_files') return <FolderTree size={14}/>;
  if (name === 'read_file') return <FileText size={14}/>;
  if (name === 'search_files') return <Search size={14}/>;
  if (name === 'edit_file') return <FilePenLine size={14}/>;
  return <Terminal size={14}/>;
}

function label(step:AgentStep) {
  const input = step.input || {};
  switch (step.name) {
    case 'list_files': return 'List workspace files';
    case 'read_file': return `Read ${String(input.path || 'file')}`;
    case 'search_files': return `Search: ${String(input.query || '').slice(0, 80)}`;
    case 'edit_file': return `${input.path ? 'Edit ' : 'Create '}${String(input.path || 'file')}`;
    case 'run_command': return `Run: ${String(input.command || '').slice(0, 120)}`;
    default: return step.name;
  }
}

export default function AgentActivity({
  status,
  step,
  maxSteps,
  steps,
  approval,
  busy,
  onApprove,
}:{
  status:string;
  step:number;
  maxSteps:number;
  steps:AgentStep[];
  approval:AgentApproval|null;
  busy:boolean;
  onApprove:(id:string,approved:boolean)=>void;
}) {
  return <div className="agent-activity">
    <div className="agent-activity-head">
      <span className="agent-badge"><Bot size={13}/> Agent</span>
      <span className="agent-status">{status || (busy ? 'Working...' : 'Ready')}</span>
      <span className="agent-progress">{step}/{maxSteps}</span>
    </div>
    {steps.length > 0 && <div className="agent-steps">
      {steps.map(s => <div className={'agent-step '+s.status} key={s.id}>
        <span className="agent-step-icon">
          {s.status === 'running' ? <Loader2 size={13} className="spin"/> : s.status === 'error' ? <CircleAlert size={13}/> : <ToolIcon name={s.name}/>}
        </span>
        <span className="agent-step-label">{label(s)}</span>
        {s.status === 'done' && <Check size={12} className="agent-step-check"/>}
        {s.status === 'error' && <X size={12} className="agent-step-error"/>}
        {s.output && s.status !== 'running' && <details className="agent-step-output"><summary><ChevronRight size={12}/> Output</summary><pre>{s.output.slice(0, 6000)}</pre></details>}
      </div>)}
    </div>}
    {approval && <div className="agent-approval" role="dialog" aria-label={approval.title}>
      <div className="agent-approval-head"><CircleAlert size={14}/><strong>{approval.title}</strong></div>
      <pre className="agent-approval-detail">{approval.detail.slice(0, 6000)}</pre>
      <div className="agent-approval-actions">
        <button onClick={()=>onApprove(approval.id,false)}>Deny</button>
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
  };
  if (existing >= 0) return steps.map((s,i)=>i===existing?{...s,...next}:s);
  return [...steps,next];
}
