'use client';
import {useCallback,useEffect,useState} from 'react';
import {Check, ChevronDown, ChevronRight, GitBranch, History, Minus, Plus, RefreshCw, Undo2} from 'lucide-react';

type GitFile={path:string;status:string;staged:boolean};
type Status={repo:boolean;branch:string;upstream:string;ahead:number;behind:number;staged:GitFile[];unstaged:GitFile[];untracked:GitFile[]};
const api='http://127.0.0.1:3001';
async function git(body:unknown){
  const r=await fetch(api+'/git',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const d=await r.json().catch(()=>({message:'Git request failed'}));
  if(!r.ok)throw Error(Array.isArray(d.message)?d.message.join(', '):d.message||'Git request failed');
  return d;
}
const statusLabel=(s:string)=>({'M':'Modified','A':'Added','D':'Deleted','R':'Renamed','??':'Untracked','U':'Conflict'}[s]||s);
const statusClass=(s:string)=>s==='A'||s==='??'?'add':s==='D'?'del':'mod';

export default function SourceControlView({version,onOpenDiff,onOpenFile,onChanged}:{version:number;onOpenDiff:(path:string,staged:boolean)=>void;onOpenFile:(path:string)=>void;onChanged:()=>void}){
  const [status,setStatus]=useState<Status|null>(null);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [showLog,setShowLog]=useState(false);
  const [log,setLog]=useState<string[]>([]);
  const [collapsed,setCollapsed]=useState({staged:false,changes:false});

  const refresh=useCallback(async()=>{
    try{
      const s:any=await git({action:'status'});
      setStatus(s);setError('');
      if(showLog){const l:any=await git({action:'log'});setLog(l.entries||[]);}
    }catch(e:any){setError(e.message||String(e));}
  },[showLog]);

  useEffect(()=>{void refresh();},[refresh,version]);
  useEffect(()=>{const onFocus=()=>void refresh();window.addEventListener('focus',onFocus);return()=>window.removeEventListener('focus',onFocus);},[refresh]);

  async function run(action:string,body:Record<string,unknown>={},success?:string){
    if(busy)return;
    setBusy(true);setError('');setNotice('');
    try{
      const s:any=await git({action,...body});
      if(s&&'branch'in s)setStatus(s);
      if(success)setNotice(success);
      if(message&&(action==='commit'))setMessage('');
      onChanged();await refresh();
    }catch(e:any){setError(e.message||String(e));}
    finally{setBusy(false);}
  }

  const changes=[...(status?.unstaged||[]),...(status?.untracked||[])];
  const staged=status?.staged||[];
  const total=changes.length+staged.length;

  return <div className="side-view git-view">
    <div className="view-title"><span>SOURCE CONTROL</span><div className="view-title-actions">
      <button title="Refresh" onClick={()=>void refresh()}><RefreshCw size={14}/></button>
      <button className={showLog?'on':''} title="Commit history" onClick={()=>setShowLog(v=>!v)}><History size={14}/></button>
    </div></div>
    {status?.repo ? <>
      <div className="git-commit-box">
        <textarea aria-label="Commit message" placeholder="Message (Ctrl+Enter to commit)" value={message} onChange={e=>setMessage(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey))void run('commit',{message});}}/>
        <div className="git-commit-actions">
          <span className="git-branch-chip" title={status.upstream||status.branch}><GitBranch size={12}/>{status.branch}{(status.ahead||status.behind)?` ${status.ahead?`↑${status.ahead}`:''}${status.behind?`↓${status.behind}`:''}`:''}</span>
          <button className="git-commit-btn" disabled={!message.trim()||!staged.length||busy} onClick={()=>void run('commit',{message},'Commit created')}><Check size={13}/> Commit</button>
        </div>
      </div>
      {(error||notice)&&<div className={'git-notice '+(error?'error':'ok')}>{error||notice}</div>}
      <div className="git-groups">
        <div className="git-group">
          <div className="git-group-head" onClick={()=>setCollapsed(c=>({...c,staged:!c.staged}))}>
            {collapsed.staged?<ChevronRight size={13}/>:<ChevronDown size={13}/>}<span>STAGED CHANGES</span><small>{staged.length}</small>
            {staged.length>0&&<button title="Unstage all" disabled={busy} onClick={e=>{e.stopPropagation();void run('unstage',{files:staged.map(f=>f.path)},'Unstaged all changes');}}><Minus size={13}/></button>}
          </div>
          {!collapsed.staged&&staged.map(f=><div className="git-file" key={'s'+f.path}>
            <button className="git-file-main" onClick={()=>onOpenDiff(f.path,true)} title={`View staged diff: ${f.path}`}><span className={'git-status-badge '+statusClass(f.status)}>{f.status}</span><span className="git-file-path">{f.path}</span><small>{statusLabel(f.status)}</small></button>
            <div className="git-file-actions">
              <button title="Unstage" disabled={busy} onClick={()=>void run('unstage',{files:[f.path]})}><Minus size={12}/></button>
              <button title="Discard changes" disabled={busy} onClick={()=>{if(window.confirm(`Discard local changes in ${f.path}?`))void run('discard',{files:[f.path]},'Changes discarded');}}><Undo2 size={12}/></button>
            </div>
          </div>)}
        </div>
        <div className="git-group">
          <div className="git-group-head" onClick={()=>setCollapsed(c=>({...c,changes:!c.changes}))}>
            {collapsed.changes?<ChevronRight size={13}/>:<ChevronDown size={13}/>}<span>CHANGES</span><small>{changes.length}</small>
            {changes.length>0&&<button title="Stage all" disabled={busy} onClick={e=>{e.stopPropagation();void run('stage',{files:changes.map(f=>f.path)},'Staged all changes');}}><Plus size={13}/></button>}
          </div>
          {!collapsed.changes&&changes.map(f=><div className="git-file" key={'c'+f.path}>
            <button className="git-file-main" onClick={()=>f.status==='??'?onOpenFile(f.path):onOpenDiff(f.path,false)} title={`${f.path} — ${statusLabel(f.status)}`}><span className={'git-status-badge '+statusClass(f.status)}>{f.status==='??'?'U':f.status}</span><span className="git-file-path">{f.path}</span><small>{statusLabel(f.status)}</small></button>
            <div className="git-file-actions">
              <button title="Stage" disabled={busy} onClick={()=>void run('stage',{files:[f.path]})}><Plus size={12}/></button>
              {f.status!=='??'&&<button title="Discard changes" disabled={busy} onClick={()=>{if(window.confirm(`Discard local changes in ${f.path}?`))void run('discard',{files:[f.path]},'Changes discarded');}}><Undo2 size={12}/></button>}
            </div>
          </div>)}
        </div>
        {!total&&!showLog&&<div className="side-empty"><Check size={22}/><p>Working tree clean</p><small>Changes you make to files will appear here.</small></div>}
      </div>
      {showLog&&<div className="git-log"><div className="git-log-head">COMMIT HISTORY</div>{log.length?log.map((line,i)=><div className="git-log-entry" key={i}>{line}</div>):<div className="side-empty">No commits yet.</div>}</div>}
    </> : <div className="side-empty"><GitBranch size={22}/><p>Not a Git repository</p><button className="secondary-action" disabled={busy} onClick={()=>void run('init',{},'Repository initialized')}>Initialize repository</button></div>}
  </div>;
}
