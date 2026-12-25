'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {CaseSensitive, ChevronDown, ChevronRight, Replace, Search, WholeWord, Regex, X} from 'lucide-react';

const api='http://127.0.0.1:3001';
type Match={line:number;column:number;length:number;text:string;ranges:[number,number][]};
type FileResult={path:string;matches:Match[];truncated?:boolean};

async function post(route:string,body:unknown){
  const r=await fetch(api+'/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const d=await r.json().catch(()=>({message:'Request failed'}));
  if(!r.ok)throw Error(Array.isArray(d.message)?d.message.join(', '):d.message||'Request failed');
  return d;
}

function Highlighted({text,ranges}:{text:string;ranges:[number,number][]}){
  const out:React.ReactNode[]=[];let pos=0;
  for(const [start,len] of ranges){
    if(start<pos)continue;
    if(start>pos)out.push(<span key={'t'+pos}>{text.slice(pos,start)}</span>);
    out.push(<mark key={'m'+start}>{text.slice(start,start+len)||' '}</mark>);
    pos=start+Math.max(len,1);
  }
  if(pos<text.length)out.push(<span key={'e'+pos}>{text.slice(pos)}</span>);
  return <>{out}</>;
}

export default function SearchView({version,onOpen,onChanged}:{version:number;onOpen:(path:string,line?:number,column?:number)=>void;onChanged:(paths:string[])=>void}){
  const [query,setQuery]=useState('');
  const [replacement,setReplacement]=useState('');
  const [regex,setRegex]=useState(false);
  const [caseSensitive,setCaseSensitive]=useState(false);
  const [wholeWord,setWholeWord]=useState(false);
  const [include,setInclude]=useState('');
  const [showReplace,setShowReplace]=useState(false);
  const [showOptions,setShowOptions]=useState(false);
  const [files,setFiles]=useState<FileResult[]>([]);
  const [total,setTotal]=useState(0);
  const [truncated,setTruncated]=useState(false);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [collapsed,setCollapsed]=useState<Record<string,boolean>>({});
  const [busy,setBusy]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  const seq=useRef(0);

  const run=useCallback(async()=>{
    const q=query.trim();
    if(!q){setFiles([]);setTotal(0);setError('');setTruncated(false);return;}
    const id=++seq.current;
    setLoading(true);setError('');
    try{
      const r:any=await post('search',{query:q,regex,caseSensitive,wholeWord,include:include.trim()||undefined});
      if(id!==seq.current)return;
      setFiles(r.files||[]);setTotal(r.totalMatches||0);setTruncated(!!r.truncated);
    }catch(e:any){if(id===seq.current){setError(e.message||String(e));setFiles([]);setTotal(0);}}
    finally{if(id===seq.current)setLoading(false);}
  },[query,regex,caseSensitive,wholeWord,include]);

  useEffect(()=>{const t=setTimeout(()=>void run(),220);return()=>clearTimeout(t);},[run,version]);

  async function replaceAll(target?:string){
    if(!query.trim()||busy)return;
    setBusy(true);setError('');
    try{
      const r:any=await post('replace',{
        query:query.trim(),replacement,regex,caseSensitive,wholeWord,
        include:include.trim()||undefined,
        files:target?[target]:files.map(f=>f.path),
      });
      onChanged(r.changed||[]);
      setError(`${r.replacements||0} replacement${r.replacements===1?'':'s'} in ${(r.changed||[]).length} file${(r.changed||[]).length===1?'':'s'}.`);
      await run();
    }catch(e:any){setError(e.message||String(e));}
    finally{setBusy(false);}
  }

  return <div className="side-view search-view">
    <div className="view-title"><span>SEARCH</span><div className="view-title-actions">
      <button className={showReplace?'on':''} title="Toggle replace" onClick={()=>setShowReplace(v=>!v)}><Replace size={14}/></button>
      <button className={showOptions?'on':''} title="Toggle search details" onClick={()=>setShowOptions(v=>!v)}><ChevronDown size={14} style={{transform:showOptions?'none':'rotate(-90deg)'}}/></button>
    </div></div>
    <div className="search-controls">
      <div className="search-input-row">
        <button className="search-expand" onClick={()=>setShowOptions(v=>!v)} title="Toggle search details">{showOptions?<ChevronDown size={13}/>:<ChevronRight size={13}/>}</button>
        <div className="search-box">
          <Search size={13}/>
          <input ref={input} aria-label="Search in workspace" placeholder="Search across files" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void run();}}/>
          {query&&<button title="Clear search" onClick={()=>{setQuery('');input.current?.focus();}}><X size={12}/></button>}
        </div>
      </div>
      {showReplace && <div className="search-replace-row"><input aria-label="Replace with" placeholder="Replace" value={replacement} onChange={e=>setReplacement(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void replaceAll();}}/><button title="Replace all in results" disabled={!query.trim()||busy} onClick={()=>void replaceAll()}>Replace all</button></div>}
      <div className="search-options">
        <button className={regex?'on':''} title="Use regular expression" onClick={()=>setRegex(v=>!v)}><Regex size={13}/></button>
        <button className={caseSensitive?'on':''} title="Match case" onClick={()=>setCaseSensitive(v=>!v)}><CaseSensitive size={13}/></button>
        <button className={wholeWord?'on':''} title="Match whole word" onClick={()=>setWholeWord(v=>!v)}><WholeWord size={13}/></button>
        <span className="search-spacer"/>
        {loading&&<span className="search-loading">Searching…</span>}
      </div>
      {showOptions && <div className="search-include"><input aria-label="Files to include" placeholder="Files to include (e.g. *.ts, src/**)" value={include} onChange={e=>setInclude(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void run();}}/></div>}
    </div>
    {error&&<div className="search-error">{error}</div>}
    <div className="search-results">
      {query.trim() && !loading && !error && <div className="search-summary">{total} result{total===1?'':'s'} in {files.length} file{files.length===1?'':'s'}{truncated?' (truncated)':''}</div>}
      {files.map(f=><div className="search-file" key={f.path}>
        <div className="search-file-head" onClick={()=>setCollapsed(c=>({...c,[f.path]:!c[f.path]}))}>
          {collapsed[f.path]?<ChevronRight size={13}/>:<ChevronDown size={13}/>}
          <span className="search-file-name" title={f.path}>{f.path.split('/').at(-1)}<small>{f.path.includes('/')?f.path.slice(0,f.path.lastIndexOf('/')):''}</small></span>
          <span className="search-count">{f.matches.reduce((n,m)=>n+m.ranges.length,0)}</span>
          {showReplace&&<button className="search-file-replace" title="Replace all in this file" onClick={e=>{e.stopPropagation();void replaceAll(f.path);}}><Replace size={12}/></button>}
        </div>
        {!collapsed[f.path]&&f.matches.map((m,i)=><button className="search-match" key={i} onClick={()=>onOpen(f.path,m.line,m.column)} title={`${f.path}:${m.line}:${m.column}`}>
          <span className="search-line-no">{m.line}</span>
          <code><Highlighted text={m.text} ranges={m.ranges}/></code>
        </button>)}
      </div>)}
      {!query.trim()&&<div className="side-empty"><Search size={22}/><p>Search across every file in the workspace.</p><small>Use * and ** in Files to include. Toggle regex, case or whole-word matching.</small></div>}
    </div>
  </div>;
}
