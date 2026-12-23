'use client';
import {useEffect,useRef,useState} from 'react';
import Welcome from './Welcome';
import SettingsDialog from './SettingsDialog';
import ChatMessage from './ChatMessage';
import ReviewChanges,{type ProposedChange} from './ReviewChanges';
import TerminalPanel from './TerminalPanel';
import CodeEditor,{type EditorHandle,type Problem} from './CodeEditor';
import {Activity, Plus, Save, House, ArrowRight, Bot, Braces, Check, ChevronDown, ChevronRight, CircleHelp, Code2, Command, FileCode2, FileText, Folder, FolderOpen, GitBranch, Layers3, MessageSquare, PanelRightClose, Play, Search, Send, Settings2, Sparkles, Terminal, X} from 'lucide-react';
type Entry={name:string;path:string;directory:boolean;children?:Entry[]};
type Message={role:'user'|'assistant';content:string};

const api='http://127.0.0.1:3001';
const initial="import { createServer } from 'node:http';\nimport { getGreeting } from './greeting';\n\nconst PORT = 3000;\n\nconst server = createServer((req, res) => {\n  const url = new URL(req.url ?? '/', \u0060http://localhost:\u0024{PORT}\u0060);\n\n  if (url.pathname === '/') {\n    res.writeHead(200, { 'Content-Type': 'application/json' });\n    res.end(JSON.stringify({ message: getGreeting() }));\n    return;\n  }\n\n  res.writeHead(404);\n  res.end('Not found');\n});\n\nserver.listen(PORT, () => {\n  console.log(\u0060Server running on http://localhost:\u0024{PORT}\u0060);\n});";
const seed:Entry[]=[{name:'src',path:'src',directory:true,children:[{name:'index.ts',path:'src/index.ts',directory:false},{name:'greeting.ts',path:'src/greeting.ts',directory:false}]},{name:'README.md',path:'README.md',directory:false}];
async function request(route:string,body?:unknown){const r=await fetch(api+'/'+route,body===undefined?undefined:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await r.json();if(!r.ok)throw new Error(Array.isArray(data.message)?data.message.join(', '):data.message||'Request failed');return data;}
function FileIcon({name}:{name:string}){return name.endsWith('.ts')||name.endsWith('.tsx')?<span className="ts-icon">TS</span>:<FileText size={15} className="muted"/>}
export default function Workspace(){
 const [tree,setTree]=useState<Entry[]>(seed),[workspace,setWorkspace]=useState('starter-workspace'),[open,setOpen]=useState<string[]>(['src']),[tabs,setTabs]=useState<string[]>(['src/index.ts']),[active,setActive]=useState('src/index.ts'),[contents,setContents]=useState<Record<string,string>>({'src/index.ts':initial}),[dirty,setDirty]=useState<string[]>([]),[messages,setMessages]=useState<Message[]>([]),[prompt,setPrompt]=useState(''),[busy,setBusy]=useState(false),[status,setStatus]=useState('Ready'),[bottom,setBottom]=useState(true),[panel,setPanel]=useState('Output'),[chat,setChat]=useState(true),[filter,setFilter]=useState(''),[search,setSearch]=useState(false),[folderPrompt,setFolderPrompt]=useState(false),[folderPath,setFolderPath]=useState(''),[cursor,setCursor]=useState([1,1]),[logs,setLogs]=useState('Workspace initialized.\nTypeScript language mode ready.');
 const [mode,setMode]=useState<'ask'|'edit'>('ask'),[pending,setPending]=useState<ProposedChange[]|null>(null);
 const [problems,setProblems]=useState<Problem[]>([]);
 const [workspaceRoot,setWorkspaceRoot]=useState(''),[suggestion,setSuggestion]=useState<{path:string;offset:number;text:string}|null>(null),[completing,setCompleting]=useState(false);
 const [recent,setRecent]=useState<string[]>([]);
 useEffect(()=>{try{const r=JSON.parse(localStorage.getItem('akis-recent')||'[]');if(Array.isArray(r))setRecent(r.filter((p:unknown)=>typeof p==='string').slice(0,5));}catch{}},[]);
 function remember(p:string){setRecent(old=>{const next=[p,...old.filter(x=>x!==p)].slice(0,5);try{localStorage.setItem('akis-recent',JSON.stringify(next));}catch{}return next;});}
 const [createMode,setCreateMode]=useState<'file'|'folder'|null>(null),[newName,setNewName]=useState(''),[createError,setCreateError]=useState('');
 const [welcome,setWelcome]=useState(true),[settings,setSettings]=useState(false),[connected,setConnected]=useState(false),[aiReady,setAiReady]=useState(false),[fontSize,setFontSize]=useState(13);
 useEffect(()=>{try{const n=Number(localStorage.getItem('akis-font-size'));if(n>=11&&n<=22)setFontSize(n);}catch{};request('settings').then(d=>{setConnected(true);setAiReady(d.ready);}).catch(()=>setConnected(false));},[]);
 useEffect(()=>{const handle=(e:KeyboardEvent)=>{if(e.key==='Escape'){setSettings(false);setPending(null);setSearch(false);setFilter('');setCreateMode(null);setFolderPrompt(false);}};window.addEventListener('keydown',handle);return()=>window.removeEventListener('keydown',handle);},[]);
 useEffect(()=>{const toggle=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.code==='Backquote'){e.preventDefault();setWelcome(false);setPanel('Terminal');setBottom(true);}};window.addEventListener('keydown',toggle);return()=>window.removeEventListener('keydown',toggle);},[]);
 const editor=useRef<EditorHandle>(null),end=useRef<HTMLDivElement>(null);
 const content=contents[active]||'';
 async function refresh(){const t=await request('tree');setTree(t.entries);setWorkspace(t.name);setWorkspaceRoot(t.path);}
 useEffect(()=>{refresh().then(()=>request('read',{path:'src/index.ts'})).then(r=>setContents(c=>({...c,'src/index.ts':r.content}))).catch(()=>setStatus('API offline'));},[]);
 useEffect(()=>{end.current?.scrollIntoView({block:'nearest'});},[messages,busy]);
 async function selectFile(p:string){setSuggestion(null);try{if(contents[p]===undefined){const r=await request('read',{path:p});setContents(c=>({...c,[p]:r.content}));}setTabs(t=>t.includes(p)?t:[...t,p]);setWelcome(false);setActive(p);setCursor([1,1]);}catch(e){setStatus(String(e));}}
 async function save(){if(!active)return;try{await request('save',{path:active,content});setDirty(d=>d.filter(p=>p!==active));setStatus('Saved');setLogs(l=>l+'\nSaved '+active);}catch(e){setStatus(String(e));}}
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key==='s'){e.preventDefault();void save();}if((e.ctrlKey||e.metaKey)&&e.key==='p'){e.preventDefault();setSearch(true);}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);});
 async function createEntry(){if(!createMode||!newName.trim())return;try{const r=await request('create',{name:newName.trim(),directory:createMode==='folder'});await refresh();if(createMode==='file'){await selectFile(r.path);}else{setOpen(o=>[...o,r.path]);}setCreateMode(null);setNewName('');setCreateError('');}catch(e){setCreateError(String(e instanceof Error?e.message:e));}}
 async function choose(){if(dirty.length&&!window.confirm('Discard unsaved changes and open another workspace?'))return;if(window.desktop){const p=await window.desktop.chooseWorkspace();if(p)await switchWorkspace(p);}else setFolderPrompt(true);}
 async function openStarter(){if(dirty.length&&!window.confirm('Discard unsaved changes and open the starter workspace?'))return;try{await request('starter',{});await refresh();setTabs([]);setActive('');setContents({});setDirty([]);setMessages([]);setOpen(['src']);setStatus('Starter workspace opened');const r=await request('read',{path:'src/index.ts'});setContents({'src/index.ts':r.content});setTabs(['src/index.ts']);setActive('src/index.ts');setWelcome(false);}catch(e){setStatus(String(e));}}
 async function getCompletion(){
  if(!active||welcome||completing||!editor.current)return;
  const offset=editor.current.getOffset(),snapshot=editor.current.getValue(),file=active;
  setCompleting(true);setSuggestion(null);
  try{const r=await request('complete',{before:snapshot.slice(0,offset),after:snapshot.slice(offset)});
   if(editor.current?.getValue()===snapshot&&editor.current.getOffset()===offset&&r.text)setSuggestion({path:file,offset,text:r.text});
   else if(!r.text)setStatus('No completion returned');
  }catch(e){setStatus(String(e instanceof Error?e.message:e));setBottom(true);setPanel('Output');setLogs(l=>l+'\n'+String(e instanceof Error?e.message:e));}
  finally{setCompleting(false);}
 }
 function acceptCompletion(){
  if(!suggestion||suggestion.path!==active||editor.current?.getOffset()!==suggestion.offset)return false;
  const {offset,text}=suggestion;
  setContents(c=>({...c,[active]:(c[active]||'').slice(0,offset)+text+(c[active]||'').slice(offset)}));
  setDirty(d=>d.includes(active)?d:[...d,active]);setSuggestion(null);setStatus('Completion inserted');
  requestAnimationFrame(()=>editor.current?.focusAt(offset+text.length));return true;
 }
 function applyCode(code:string){if(!active)return;setContents(c=>({...c,[active]:code}));setDirty(d=>d.includes(active)?d:[...d,active]);setWelcome(false);setStatus('Suggestion applied � Save to write changes');}
 async function switchWorkspace(p:string){try{await request('workspace',{path:p});remember(p);await refresh();setWelcome(true);setTabs([]);setActive('');setContents({});setDirty([]);setMessages([]);setOpen([]);setFolderPrompt(false);setStatus('Workspace opened');}catch(e){setStatus(String(e));}}
 async function send(text=prompt){
  if(!text.trim()||busy)return;
  const next:Message[]=[...messages,{role:'user',content:text.trim()}];
  setMessages(next);setPrompt('');setBusy(true);
  try{
   if(mode==='edit'){
    if(welcome||!tabs.length)throw Error('Open one or more files before using edit mode.');
    if(tabs.length>12)throw Error('Edit mode supports up to 12 open files.');
    const files=tabs.map(p=>({path:p,content:contents[p]||''}));
    const r=await request('edit',{instruction:text.trim(),files});
    const changes:ProposedChange[]=r.files.filter((f:{path:string;content:string})=>files.some(x=>x.path===f.path&&x.content!==f.content)).map((f:{path:string;content:string})=>({path:f.path,original:files.find(x=>x.path===f.path)!.content,modified:f.content}));
    if(changes.length)setPending(changes);
    setMessages([...next,{role:'assistant',content:r.summary+(changes.length?'\nReview '+changes.length+' proposed file change(s).':'\nNo file changes proposed.')}]);
   }else{
    const r=await request('chat',{messages:next,context:welcome?'':active+'\n'+content});
    setMessages([...next,{role:'assistant',content:r.content}]);
   }
  }catch(e){setMessages([...next,{role:'assistant',content:String(e instanceof Error?e.message:e)}]);}
  finally{setBusy(false);}
 }
 function applyReview(changes:ProposedChange[]){
  const valid=changes.filter(c=>contents[c.path]===c.original);
  setContents(c=>({...c,...Object.fromEntries(valid.map(v=>[v.path,v.modified]))}));
  setDirty(d=>Array.from(new Set([...d,...valid.map(v=>v.path)])));
  if(valid.length){setActive(valid[0].path);setWelcome(false);setSuggestion(null);}
  setPending(null);setStatus(valid.length===changes.length?'Changes applied to editor · Save to write': 'Some files changed during review and were skipped');
 }
 function renderTree(entries:Entry[],depth=0):React.ReactNode{return entries.filter(e=>!filter||e.name.toLowerCase().includes(filter.toLowerCase())||e.directory).map(e=><div key={e.path}><button className={'tree-row '+(active===e.path?'selected':'')} style={{paddingLeft:12+depth*15}} onClick={()=>e.directory?setOpen(o=>o.includes(e.path)?o.filter(x=>x!==e.path):[...o,e.path]):void selectFile(e.path)}>{e.directory?(open.includes(e.path)?<ChevronDown size={14}/>:<ChevronRight size={14}/>):<span className="spacer"/>}{e.directory?(open.includes(e.path)?<FolderOpen size={16} className="folder-icon"/>:<Folder size={16} className="folder-icon"/>):<FileIcon name={e.name}/>}<span>{e.name}</span>{dirty.includes(e.path)&&<i className="dot"/>}</button>{e.directory&&open.includes(e.path)&&renderTree(e.children||[],depth+1)}</div>);}
 const flatten=(es:Entry[]):Entry[]=>es.flatMap(e=>e.directory?flatten(e.children||[]):[e]);
 function closeTab(p:string){if(dirty.includes(p)){setStatus('Save changes before closing');return;}const t=tabs.filter(x=>x!==p);setTabs(t);if(active===p)setActive(t.at(-1)||'');}
 return <main className="shell">
 <header className="topbar"><div className="brand"><div className="brand-mark"><Layers3 size={19}/></div><strong>Akis Studio</strong><span className="brand-divider"/><span className="edition">Workspace</span></div><button className="command" onClick={()=>setSearch(true)}><Search size={15}/><span>Search files by name</span><kbd>Ctrl P</kbd></button><div className="top-actions"><span className="local"><i/> {connected?'Local session':'Connecting'}</span><button className="icon-btn" title="Toggle assistant" onClick={()=>setChat(!chat)}><MessageSquare size={18}/></button></div></header>
 <div className="workbench">
 <nav className="rail"><button className="rail-active" title="Explorer"><FilesIcon/></button><button title="Search files" onClick={()=>setSearch(true)}><Search size={21}/></button><button title="Assistant" onClick={()=>setChat(!chat)}><Sparkles size={21}/></button><div className="rail-space"/><button title="Settings" onClick={()=>setSettings(true)}><Settings2 size={20}/></button><button title="Help" onClick={()=>{setPanel('Output');setBottom(true);setLogs('Open a folder with the Explorer button. Save with Ctrl+S. Configure OPENAI_API_KEY on the backend for AI chat.');}}><CircleHelp size={20}/></button></nav>
 <aside className="explorer"><div className="section-head"><span>EXPLORER</span><div className="explorer-actions"><button className="small-btn" title="Create file or folder" onClick={()=>{setNewName('');setCreateError('');setCreateMode('file');}}><Plus size={16}/></button><button className="small-btn" title="Open workspace folder" onClick={()=>void choose()}><FolderOpen size={16}/></button></div></div><div className="project-head"><ChevronDown size={14}/><strong>{workspace}</strong></div><div className="tree">{renderTree(tree)}</div><div className="side-bottom"><GitBranch size={15}/><span>Workspace files</span></div></aside>
 <section className="center" style={{'--editor-font':fontSize+'px'} as React.CSSProperties}><div className="tabs"><button className={'home-tab '+(welcome?'home-active':'')} onClick={()=>setWelcome(true)}><House size={15}/> Welcome</button>{!welcome&&tabs.map(p=><div className={'tab '+(active===p?'tab-active':'')} key={p}><button onClick={()=>void selectFile(p)}><FileIcon name={p}/>{p.split('/').at(-1)}</button><button className="tab-close" title="Close tab" onClick={()=>closeTab(p)}>{dirty.includes(p)?<i className="dot"/>:<X size={13}/>}</button></div>)}<div className="tab-fill"/>{!welcome&&active&&<button className="small-btn save-tab" title="Save file (Ctrl+S)" onClick={()=>void save()}><Save size={15}/></button>}{!welcome&&active&&<button className="small-btn save-tab" title="AI completion (Ctrl+Alt+Space)" disabled={completing} onClick={()=>void getCompletion()}><Sparkles size={15}/></button>}</div>
 {welcome?<Welcome onOpen={()=>void choose()} onStarter={()=>void openStarter()} onSettings={()=>setSettings(true)} onSearch={()=>setSearch(true)} connected={connected} aiReady={aiReady} recent={recent} onRecent={p=>{if(!dirty.length||window.confirm('Discard unsaved changes and open this workspace?'))void switchWorkspace(p);}}/>:<><div className="breadcrumb">{active?active.split('/').map((p,i)=><span key={i}>{i>0&&<ChevronRight size={13}/>}{i===active.split('/').length-1?<FileCode2 size={14}/>:<Folder size={14}/>}{p}</span>):'No file selected'}</div>
 {active?<div className="editor-area monaco-area"><CodeEditor ref={editor} path={active} workspace={workspaceRoot} value={content} fontSize={fontSize}
  onChange={value=>{setSuggestion(null);setContents(c=>({...c,[active]:value}));setDirty(d=>d.includes(active)?d:[...d,active]);}}
  onCursor={(line,column)=>setCursor([line,column])} onProblems={setProblems} onRequestCompletion={()=>void getCompletion()} onAcceptCompletion={acceptCompletion}/>
  {suggestion&&suggestion.path===active&&<div className="completion-card"><div><Sparkles size={13}/> AI completion</div><pre>{suggestion.text.slice(0,500)}</pre><button onClick={acceptCompletion}>Accept · Tab</button><button onClick={()=>setSuggestion(null)}>Dismiss</button></div>}
 </div>:<div className="empty-editor"><Code2 size={32}/><p>Open a file from the Explorer</p></div>}</>}
 <div className="panel" hidden={welcome}><div className="panel-head"><div className="panel-tabs">{['Output','Problems','Terminal'].map(p=><button key={p} className={panel===p&&bottom?'panel-active':''} onClick={()=>{setPanel(p);setBottom(true);}}>{p}{p==='Problems'&&<small>{problems.length}</small>}</button>)}</div><button className="small-btn" title="Toggle panel" onClick={()=>setBottom(!bottom)}><ChevronDown size={16}/></button></div>{bottom&&panel!=='Terminal'&&<div className="panel-body">{panel==='Output'?logs:problems.length?problems.map((m,i)=><button className="problem-row" key={i} onClick={()=>editor.current?.focusAtLine(m.line,m.column)}>Ln {m.line}:{m.column} · {m.message}</button>):'No problems in the active file.'}</div>}<div hidden={!bottom||panel!=='Terminal'}><TerminalPanel cwd={workspaceRoot}/></div></div>
 </section>
 {chat&&<aside className="assistant"><div className="assistant-head"><div><Sparkles size={17}/><strong>AI Assistant</strong></div><button className="small-btn" title="Close assistant" onClick={()=>setChat(false)}><PanelRightClose size={16}/></button></div>
 <div className="chat-body">{messages.length===0?<div className="welcome"><div className="spark-box"><Sparkles size={25}/></div><h2>What are we building?</h2><p>Ask questions about your code, explore a file, or get help with your next change.</p><div className="suggestions">{['Explain this file','Find potential issues','Suggest improvements'].map(s=><button key={s} onClick={()=>void send(s)}><span>{s}</span><ArrowRight size={15}/></button>)}</div></div>:messages.map((m,i)=><ChatMessage key={i} role={m.role} content={m.content} canApply={!welcome&&!!active} onApply={applyCode}/>)}{busy&&<p className="muted">Thinking…</p>}<div ref={end}/></div>
 <div className="composer"><div className="composer-modes"><div className="mode-switch">{(['ask','edit'] as const).map(m=><button key={m} className={mode===m?'active':''} onClick={()=>setMode(m)}>{m==='ask'?'Ask':'Edit'}</button>)}</div><span>{mode==='edit'?'Uses open files':'Current file context'}</span></div><div className="input-box"><textarea aria-label="Ask AI assistant" placeholder={mode==='edit'?'Describe changes to open files…':'Ask about your code…'} value={prompt} onChange={e=>setPrompt(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void send();}}}/><div className="input-foot"><span className="context"><Braces size={13}/>{welcome?'No file selected':active.split('/').at(-1)||'No file'}</span><button className="send" disabled={busy||!prompt.trim()} title="Send message" onClick={()=>void send()}><ArrowRight size={17}/></button></div></div><div className="hint">Enter to send · Shift+Enter for newline</div></div>
 </aside>}
 </div>
 <footer className="statusbar"><span><GitBranch size={13}/> Local workspace</span><span className="status-middle"><Activity size={13}/> {status}</span><span>Ln {cursor[0]}, Col {cursor[1]}</span><span>UTF-8</span><span><Braces size={13}/> {welcome?'Workspace':active.endsWith('.tsx')?'TypeScript React':active.endsWith('.ts')?'TypeScript':active.endsWith('.js')?'JavaScript':'Plain text'}</span></footer>
 {createMode&&<div className="overlay" onMouseDown={()=>setCreateMode(null)}><div className="dialog" role="dialog" aria-modal="true" aria-label="Create file or folder" onMouseDown={e=>e.stopPropagation()}><h3>Create in workspace</h3><div className="create-options">{(['file','folder'] as const).map(m=><button key={m} className={createMode===m?'current':''} onClick={()=>{setCreateMode(m);setCreateError('');}}>{m==='file'?'File':'Folder'}</button>)}</div><input autoFocus placeholder={createMode==='file'?'e.g. src/example.ts':'e.g. src/features'} value={newName} onChange={e=>setNewName(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void createEntry();if(e.key==='Escape')setCreateMode(null);}}/>{createError&&<p className="create-error">{createError}</p>}<div className="dialog-actions"><button onClick={()=>setCreateMode(null)}>Cancel</button><button onClick={()=>void createEntry()}>Create</button></div></div></div>}
 {pending&&<ReviewChanges changes={pending} onClose={()=>setPending(null)} onApply={applyReview}/>}
 {settings&&<SettingsDialog onClose={()=>setSettings(false)} onReady={setAiReady} fontSize={fontSize} onFontSize={n=>{setFontSize(n);try{localStorage.setItem('akis-font-size',String(n));}catch{}}}/>}
 {search&&<div className="overlay" onClick={()=>{setSearch(false);setFilter('');}}><div className="dialog" onClick={e=>e.stopPropagation()}><input autoFocus placeholder="Search files…" value={filter} onChange={e=>setFilter(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'){setSearch(false);setFilter('');}}}/><div className="results">{flatten(tree).filter(e=>e.path.toLowerCase().includes(filter.toLowerCase())).map(e=><button key={e.path} onClick={()=>{void selectFile(e.path);setSearch(false);setFilter('');}}><FileIcon name={e.name}/>{e.path}</button>)}</div></div></div>}
 {folderPrompt&&<div className="overlay"><div className="dialog"><h3>Open workspace</h3><input placeholder="Absolute folder path" value={folderPath} onChange={e=>setFolderPath(e.target.value)}/><div className="dialog-actions"><button onClick={()=>setFolderPrompt(false)}>Cancel</button><button onClick={()=>void switchWorkspace(folderPath)}>Open folder</button></div></div></div>}
 </main>
}
function FilesIcon(){return <span className="files-icon"><FileText size={20}/></span>}


