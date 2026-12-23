'use client';
import {useEffect,useRef,useState} from 'react';
import Welcome from './Welcome';
import DesktopBar,{type ActionName} from './DesktopBar';
import QuickPicker from './QuickPicker';
import AgentActivity,{applyAgentEventStep,type AgentStep,type AgentApproval} from './AgentActivity';
import {streamReply} from '../lib/ai-stream';
import {streamAgent,respondAgentApproval} from '../lib/agent-stream';
import SettingsDialog from './SettingsDialog';
import ChatMessage from './ChatMessage';
import ReviewChanges,{type ProposedChange} from './ReviewChanges';
import TerminalPanel from './TerminalPanel';
import CodeEditor,{type EditorHandle,type Problem} from './CodeEditor';
import {Activity, ArrowRight, Bot, Braces, Check, ChevronDown, ChevronRight, CircleHelp, Code2, Command, Copy, FileCode2, FilePlus2, FileText, Folder, FolderOpen, FolderPlus, GitBranch, House, Layers3, MessageSquare, PanelBottom, PanelRightClose, Pencil, Play, Plus, RefreshCw, Save, Search, Settings2, Sparkles, Trash2, X} from 'lucide-react';

type Entry={name:string;path:string;directory:boolean;children?:Entry[]};
type Message={role:'user'|'assistant';content:string};
const api='http://127.0.0.1:3001';
const starter='src/index.ts';

async function request(route:string,body?:unknown){
  const r=await fetch(api+'/'+route,body===undefined?undefined:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await r.json().catch(()=>({message:'Request failed'}));
  if(!r.ok)throw new Error(Array.isArray((data as any).message)?(data as any).message.join(', '):(data as any).message||'Request failed');
  return data;
}
function nameOf(p:string){return p.split('/').at(-1)||p;}
function langLabel(p:string){
  if(p.endsWith('.tsx')) return 'TypeScript React';
  if(p.endsWith('.ts')) return 'TypeScript';
  if(p.endsWith('.js')) return 'JavaScript';
  if(p.endsWith('.jsx')) return 'JavaScript React';
  if(p.endsWith('.json')) return 'JSON';
  if(p.endsWith('.css')) return 'CSS';
  if(p.endsWith('.md')) return 'Markdown';
  return 'Plain text';
}
function FileIcon({name}:{name:string}){
  const ext=name.split('.').at(-1)?.toLowerCase();
  if(ext==='ts'||ext==='tsx') return <span className="ts-icon">TS</span>;
  if(ext==='js'||ext==='jsx') return <span className="ts-icon js">JS</span>;
  if(ext==='json') return <Braces size={15} className="muted"/>;
  return <FileText size={15} className="muted"/>;
}

export default function Workspace(){
  const [tree,setTree]=useState<Entry[]>([]);
  const [workspace,setWorkspace]=useState('workspace');
  const [workspaceRoot,setWorkspaceRoot]=useState('');
  const [open,setOpen]=useState<string[]>([]);
  const [tabs,setTabs]=useState<string[]>([]);
  const [active,setActive]=useState('');
  const [contents,setContents]=useState<Record<string,string>>({});
  const [dirty,setDirty]=useState<string[]>([]);
  const [messages,setMessages]=useState<Message[]>([]);
  const [prompt,setPrompt]=useState('');
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('Ready');
  const [bottom,setBottom]=useState(true);
  const [panel,setPanel]=useState<'Output'|'Problems'|'Terminal'>('Terminal');
  const [panelHeight,setPanelHeight]=useState(270);
  const [panelMax,setPanelMax]=useState(false);
  const [chat,setChat]=useState(true);
  const [filter,setFilter]=useState('');
  const [search,setSearch]=useState(false);
  const [folderPrompt,setFolderPrompt]=useState(false);
  const [folderPath,setFolderPath]=useState('');
  const [cursor,setCursor]=useState([1,1]);
  const [logs,setLogs]=useState('Akis Studio ready.\nOpen a folder to start working.');
  const [mode,setMode]=useState<'ask'|'edit'>('ask');
  const [pending,setPending]=useState<ProposedChange[]|null>(null);
  const [problems,setProblems]=useState<Problem[]>([]);
  const [suggestion,setSuggestion]=useState<{path:string;offset:number;text:string}|null>(null);
  const [completing,setCompleting]=useState(false);
  const [recent,setRecent]=useState<string[]>([]);
  const [createMode,setCreateMode]=useState<'file'|'folder'|null>(null);
  const [newName,setNewName]=useState('');
  const [createError,setCreateError]=useState('');
  const [renameTarget,setRenameTarget]=useState<string|null>(null);
  const [renameName,setRenameName]=useState('');
  const [welcome,setWelcome]=useState(true);
  const [settings,setSettings]=useState(false);
  const [connected,setConnected]=useState(false);
  const [aiReady,setAiReady]=useState(false);
  const [fontSize,setFontSize]=useState(13);
  const [selectedPath,setSelectedPath]=useState('');
  const [palette,setPalette]=useState(false),[inline,setInline]=useState(false),[inlineText,setInlineText]=useState('');
  const [contextPicker,setContextPicker]=useState(false),[contextPaths,setContextPaths]=useState<string[]>([]),[useCodebase,setUseCodebase]=useState(false);
  const [streaming,setStreaming]=useState(false),[conflicts,setConflicts]=useState<string[]>([]);
  const [workspaceMode,setWorkspaceMode]=useState<'normal'|'agent'>('normal');
  const [autoApply,setAutoApply]=useState(true),[autoRun,setAutoRun]=useState(false);
  const [agentStatus,setAgentStatus]=useState('Ready'),[agentProgress,setAgentProgress]=useState({step:0,maxSteps:8});
  const [agentStepsByMessage,setAgentStepsByMessage]=useState<Record<number,AgentStep[]>>({});
  const [agentApproval,setAgentApproval]=useState<AgentApproval|null>(null);
  const streamController=useRef<AbortController|null>(null);
  const baseline=useRef<Record<string,string>>({});
  const live=useRef({tabs,dirty,contents});live.current={tabs,dirty,contents};
  const editor=useRef<EditorHandle>(null);
  const center=useRef<HTMLElement>(null);
  const end=useRef<HTMLDivElement>(null);
  const content=contents[active]||'';

  useEffect(()=>{try{const r=JSON.parse(localStorage.getItem('akis-recent')||'[]');if(Array.isArray(r))setRecent(r.filter((p:unknown)=>typeof p==='string').slice(0,6));}catch{}},[]);
  function remember(p:string){setRecent(old=>{const next=[p,...old.filter(x=>x!==p)].slice(0,6);try{localStorage.setItem('akis-recent',JSON.stringify(next));}catch{}return next;});}
  useEffect(()=>{try{const n=Number(localStorage.getItem('akis-font-size'));if(n>=11&&n<=22)setFontSize(n);}catch{}
    request('settings').then((d:any)=>{setConnected(true);setAiReady(!!d.ready);}).catch(()=>{setConnected(false);setAiReady(false);});
  },[]);
  useEffect(()=>{const handle=(e:KeyboardEvent)=>{if(e.key==='Escape'){setPalette(false);setInline(false);setContextPicker(false);setSettings(false);setPending(null);setSearch(false);setFilter('');setCreateMode(null);setFolderPrompt(false);setRenameTarget(null);}};
    window.addEventListener('keydown',handle);return()=>window.removeEventListener('keydown',handle);},[]);
  useEffect(()=>{const open=()=>{setPanel('Terminal');setBottom(true);};window.addEventListener('akis-terminal',open);return()=>window.removeEventListener('akis-terminal',open);},[]);
  useEffect(()=>{end.current?.scrollIntoView({block:'nearest'});},[messages,busy]);

  async function refresh(select?:string){
    const t:any=await request('tree');
    setTree(t.entries||[]);setWorkspace(t.name||'workspace');setWorkspaceRoot(t.path||'');
    if(select) setSelectedPath(select);
    return t;
  }
  async function loadInitial(){
    try{
      const t:any=await refresh();
      setConnected(true);
      try{const s:any=await request('settings');setAiReady(!!s.ready);}catch{}
      try{
        const r:any=await request('read',{path:starter});
        baseline.current[starter]=r.content;setContents(c=>({...c,[starter]:r.content}));setTabs([starter]);setActive(starter);setOpen(['src']);setSelectedPath(starter);
        setLogs('Workspace loaded.\nMonaco editor ready.\nOpen Terminal panel to run commands in the desktop app.');
      }catch{ /* workspace may differ */ }
      setStatus('Workspace ready');
    }catch{setConnected(false);setStatus('Local service unavailable');setLogs(l=>l+'\nCould not connect to local API on 127.0.0.1:3001.');}
  }
  useEffect(()=>{void loadInitial();},[]);

  async function selectFile(p:string){
    setSuggestion(null);
    try{
      if(contents[p]===undefined){const r:any=await request('read',{path:p});baseline.current[p]=r.content;setContents(c=>({...c,[p]:r.content}));}
      setTabs(t=>t.includes(p)?t:[...t,p]);setWelcome(false);setActive(p);setSelectedPath(p);setCursor([1,1]);
      setStatus(p);
    }catch(e:any){setStatus(e.message||String(e));}
  }
  async function save(file=active){
    if(!file) return;
    if(conflicts.includes(file)&&!window.confirm('This file changed on disk. Overwrite it with your editor version?'))return;
    const value=file===active?content:(contents[file]||'');
    try{await request('save',{path:file,content:value});baseline.current[file]=value;setConflicts(c=>c.filter(p=>p!==file));if(live.current.contents[file]===value)setDirty(d=>d.filter(p=>p!==file));setStatus('Saved '+nameOf(file));setLogs(l=>l+'\nSaved '+file);}
    catch(e:any){setStatus(e.message||String(e));setPanel('Output');setBottom(true);setLogs(l=>l+'\nSave failed: '+(e.message||String(e)));}
  }
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(!(e.ctrlKey||e.metaKey)||e.altKey)return;
      const k=e.key.toLowerCase();
      if(k==='p'){e.preventDefault();e.shiftKey?setPalette(true):setSearch(true);}
      else if(k==='s'){e.preventDefault();void save();}
      else if(k==='w'){e.preventDefault();if(active)closeTab(active);}
      else if(k==='l'){e.preventDefault();focusChat();}
      else if(k==='a'&&e.shiftKey){e.preventDefault();switchMode(workspaceMode==='normal'?'agent':'normal');}
      else if(k==='k'&&!e.shiftKey){e.preventDefault();if(active&&!welcome)setInline(true);}
      else if(e.code==='Backquote'){e.preventDefault();setWelcome(false);setPanel('Terminal');setPanelMax(false);if(e.shiftKey){setBottom(true);window.dispatchEvent(new Event('akis-terminal-new'));}else setBottom(v=>!(v&&panel==='Terminal'));}
    };
    window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true);
  });
  useEffect(()=>{
    if(!workspaceRoot)return;
    const source=new EventSource(api+'/events');let timer:ReturnType<typeof setTimeout>|undefined;
    const changed=new Set<string>();let structural=false;
    async function flush(){
      const paths=[...changed];changed.clear();const treeChanged=structural;structural=false;
      if(treeChanged)try{await refresh();}catch{}
      const state=live.current;
      for(const p of state.tabs.filter(p=>treeChanged||paths.includes(p))){
        try{
          const r:any=await request('read',{path:p});const disk:string=r.content;
          if(disk===baseline.current[p])continue;
          if(state.dirty.includes(p)){
            setConflicts(c=>c.includes(p)?c:[...c,p]);setStatus('Disk change detected: '+p);
          }else{
            baseline.current[p]=disk;setContents(c=>({...c,[p]:disk}));setConflicts(c=>c.filter(x=>x!==p));setStatus('Reloaded '+p+' from disk');
          }
        }catch{if(treeChanged)setStatus('File moved or removed: '+p);}
      }
    }
    source.onmessage=e=>{
      try{const d=JSON.parse(e.data);if(d.type==='connected')return;if(d.type==='watch-error'){setStatus('Live file watching unavailable');return;}
        if(d.path)changed.add(d.path);if(d.type==='rename'||!d.path)structural=true;
        if(timer)clearTimeout(timer);timer=setTimeout(()=>void flush(),400);
      }catch{}
    };
    return()=>{source.close();if(timer)clearTimeout(timer);};
  },[workspaceRoot]);

  function focusChat(){setChat(true);requestAnimationFrame(()=>document.querySelector<HTMLTextAreaElement>('[aria-label="Ask AI assistant"]')?.focus());}
  function switchMode(next:'normal'|'agent'){
    if(next===workspaceMode)return;
    streamController.current?.abort();
    setAgentApproval(null);
    setWorkspaceMode(next);
    setStatus(next==='agent'?'Agent mode: reads, edits and runs workspace tools':'Normal mode: chat and targeted edits');
    focusChat();
  }
  function action(a:ActionName){
    setPalette(false);
    switch(a){
      case 'open':void choose();break;
      case 'newFile':setNewName('');setCreateError('');setCreateMode('file');break;
      case 'newFolder':setNewName('');setCreateError('');setCreateMode('folder');break;
      case 'save':void save();break;
      case 'search':setSearch(true);break;
      case 'palette':setPalette(true);break;
      case 'terminal':setWelcome(false);setPanel('Terminal');setBottom(true);break;
      case 'problems':setPanel('Problems');setBottom(true);break;
      case 'output':setPanel('Output');setBottom(true);break;
      case 'chat':focusChat();break;
      case 'normalMode':switchMode('normal');break;
      case 'agentMode':switchMode('agent');break;
      case 'settings':setSettings(true);break;
      case 'welcome':setWelcome(true);break;
      case 'completion':void getCompletion();break;
      case 'inline':if(active&&!welcome)setInline(true);break;
      case 'help':setPanel('Output');setBottom(true);setLogs('Ctrl+Shift+P  Command palette\nCtrl+P  Go to file\nCtrl+L  Assistant\nCtrl+K  Inline edit\nCtrl+S  Save\nCtrl+Backquote  Terminal\nCtrl+Alt+Space  AI completion');break;
      default:editor.current?.runAction(a);
    }
  }
  const paletteItems:{id:ActionName;label:string;detail?:string}[]=[
    {id:'open',label:'File: Open folder'},{id:'newFile',label:'File: New file'},{id:'newFolder',label:'File: New folder'},
    {id:'save',label:'File: Save',detail:'Ctrl S'},{id:'search',label:'Go: Go to file',detail:'Ctrl P'},
    {id:'chat',label:'AI: Focus assistant',detail:'Ctrl L'},{id:'normalMode',label:'AI: Normal mode'},{id:'agentMode',label:'AI: Agent mode',detail:'Ctrl Shift A'},{id:'inline',label:'AI: Inline edit',detail:'Ctrl K'},
    {id:'completion',label:'AI: Request completion'},{id:'terminal',label:'Terminal: Open terminal'},
    {id:'problems',label:'View: Problems'},{id:'output',label:'View: Output'},{id:'settings',label:'Preferences: Settings'},
    {id:'find',label:'Editor: Find'},{id:'format',label:'Editor: Format document'},{id:'welcome',label:'View: Welcome'}
  ];
  function toggleContext(id:string){
    if(id==='@codebase'){setUseCodebase(v=>!v);return;}
    setContextPaths(p=>p.includes(id)?p.filter(x=>x!==id):p.length<6?[...p,id]:p);
  }
  function confirmDiscard(){return dirty.length===0||window.confirm('You have unsaved changes. Continue and discard them?');}
  async function choose(){
    if(!confirmDiscard()) return;
    if(window.desktop){const p=await window.desktop.chooseWorkspace(); if(p) await switchWorkspace(p);}
    else {setFolderPath(workspaceRoot);setFolderPrompt(true);} 
  }
  async function openStarter(){
    if(!confirmDiscard()) return;
    try{
      await request('starter',{});
      const t:any=await refresh();
      baseline.current={};setConflicts([]);setContextPaths([]);setUseCodebase(false);setTabs([]);setActive('');setContents({});setDirty([]);setMessages([]);setAgentStepsByMessage({});setAgentApproval(null);setAgentStatus('Ready');setOpen(['src']);setWelcome(true);setPending(null);setProblems([]);
      setLogs('Starter workspace opened.\n'+(t.path||''));
      remember(t.path||'');
      try{const r:any=await request('read',{path:starter});baseline.current={[starter]:r.content};setContents({[starter]:r.content});setTabs([starter]);setActive(starter);setWelcome(false);setSelectedPath(starter);}catch{}
      setStatus('Starter workspace opened');
    }catch(e:any){setStatus(e.message||String(e));}
  }
  async function switchWorkspace(p:string){
    const target=p.trim(); if(!target) return;
    try{
      const r:any=await request('workspace',{path:target});
      remember(r.path||target);
      await refresh();
      setTabs([]);setActive('');setContents({});setDirty([]);setMessages([]);setAgentStepsByMessage({});setAgentApproval(null);setAgentStatus('Ready');setOpen([]);setWelcome(true);setFolderPrompt(false);setProblems([]);setPending(null);
      setLogs(l=>l+'\nOpened workspace: '+(r.path||target));
      setStatus('Opened '+(r.name||target));
    }catch(e:any){setStatus(e.message||String(e));}
  }

  function parentForCreate(){
    if(!selectedPath) return '';
    // if selected is a file, use its directory; if dir and open, use it
    const selectedIsDir = !!findEntry(tree,selectedPath)?.directory;
    if(selectedIsDir) return selectedPath;
    const parts=selectedPath.split('/'); parts.pop(); return parts.join('/');
  }
  function findEntry(entries:Entry[],p:string):Entry|null{for(const e of entries){if(e.path===p) return e; if(e.children){const f=findEntry(e.children,p); if(f) return f;}} return null;}
  function flatten(entries:Entry[]):Entry[]{const out:Entry[]=[]; for(const e of entries){out.push(e); if(e.children) out.push(...flatten(e.children));} return out;}

  async function createEntry(){
    if(!createMode||!newName.trim()) return;
    try{
      const base=parentForCreate();
      const full=(base?base+'/':'')+newName.trim().replace(/^\/+/, '');
      const r:any=await request('create',{name:full,directory:createMode==='folder'});
      await refresh(r.path);
      if(createMode==='file'){await selectFile(r.path);} else {setOpen(o=>Array.from(new Set([...o,r.path])));} 
      setCreateMode(null);setNewName('');setCreateError('');setStatus('Created '+r.path);
      setLogs(l=>l+'\nCreated '+r.path);
    }catch(e:any){setCreateError(e.message||String(e));}
  }
  async function deleteEntry(p:string){
    const entry=findEntry(tree,p); if(!entry) return;
    if(!window.confirm(`Delete ${entry.directory?'folder':'file'} "${nameOf(p)}"?`)) return;
    try{
      await request('delete',{path:p});
      setTabs(t=>t.filter(x=>x!==p && !x.startsWith(p+'/')));
      setDirty(d=>d.filter(x=>x!==p && !x.startsWith(p+'/')));
      setContents(c=>{const n={...c}; Object.keys(n).forEach(k=>{if(k===p||k.startsWith(p+'/')) delete n[k];}); return n;});
      if(active===p||active.startsWith(p+'/')){const next=tabs.find(x=>x!==p && !x.startsWith(p+'/')); setActive(next||''); if(!next) setWelcome(true);} 
      await refresh();
      setStatus('Deleted '+p); setLogs(l=>l+'\nDeleted '+p);
    }catch(e:any){setStatus(e.message||String(e));}
  }
  async function renameEntry(){
    if(!renameTarget||!renameName.trim()) return;
    try{
      const r:any=await request('rename',{path:renameTarget,name:renameName.trim()});
      const oldPath=renameTarget; const newPath=r.path;
      const remap=(p:string)=>p===oldPath?newPath:p.startsWith(oldPath+'/')?newPath+p.slice(oldPath.length):p;
      setTabs(t=>t.map(remap));
      setDirty(d=>d.map(remap));
      setActive(a=>a?remap(a):a);
      setSelectedPath(s=>s?remap(s):s);
      setContents(c=>{const n:Record<string,string>={}; for(const [k,v] of Object.entries(c)) n[remap(k)]=v; return n;});
      setOpen(o=>o.map(remap));
      setRenameTarget(null); setRenameName('');
      await refresh(newPath);
      setStatus('Renamed to '+newPath);
    }catch(e:any){setStatus(e.message||String(e));}
  }

  async function getCompletion(){
    if(!active||welcome||completing||!editor.current) return;
    const offset=editor.current.getOffset(), snapshot=editor.current.getValue(), file=active;
    setCompleting(true); setSuggestion(null); setStatus('Requesting AI completion...');
    try{
      const r:any=await request('complete',{before:snapshot.slice(0,offset),after:snapshot.slice(offset)});
      if(editor.current?.getValue()===snapshot && editor.current.getOffset()===offset && r.text){setSuggestion({path:file,offset,text:r.text}); setStatus('Completion ready. Press Tab to accept.');}
      else if(!r.text) setStatus('No completion returned');
    }catch(e:any){setStatus(e.message||String(e)); setBottom(true); setPanel('Output'); setLogs(l=>l+'\n'+(e.message||String(e)));}
    finally{setCompleting(false);}
  }
  function acceptCompletion(){
    if(!suggestion||suggestion.path!==active||editor.current?.getOffset()!==suggestion.offset) return false;
    const {offset,text}=suggestion;
    setContents(c=>({...c,[active]:(c[active]||'').slice(0,offset)+text+(c[active]||'').slice(offset)}));
    setDirty(d=>d.includes(active)?d:[...d,active]); setSuggestion(null); setStatus('Completion inserted');
    requestAnimationFrame(()=>editor.current?.focusAt(offset+text.length));
    return true;
  }
  function applyCode(code:string){if(!active) return; setContents(c=>({...c,[active]:code})); setDirty(d=>d.includes(active)?d:[...d,active]); setWelcome(false); setStatus('Suggestion applied. Save to write changes.');}

  async function buildContext(query:string){
    const parts:string[]=[];
    if(!welcome&&active)parts.push('File: '+active+'\n'+content);
    for(const p of contextPaths){
      if(p===active&&!welcome)continue;
      const value=contents[p]??(await request('read',{path:p})).content;
      parts.push('File: '+p+'\n'+value);
    }
    if(useCodebase){
      const result:any=await request('context',{query});
      for(const f of result.files||[])if(!contextPaths.includes(f.path)&&f.path!==active)parts.push('Search result: '+f.path+'\n'+f.content);
    }
    return parts.join('\n\n').slice(0,60000);
  }
  function approveAgent(id:string,approved:boolean){
    setAgentApproval(null);
    setAgentStatus(approved?'Running approved action...':'Action denied');
    void respondAgentApproval(id,approved).catch((e:any)=>setStatus(e.message||String(e)));
  }
  async function runAgent(value:string,next:Message[],controller:AbortController){
    const index=next.length;
    setMessages([...next,{role:'assistant',content:''}]);
    setAgentStatus('Starting agent...');setAgentProgress({step:0,maxSteps:8});setAgentApproval(null);
    setAgentStepsByMessage(s=>({...s,[index]:[]}));
    let answer='';
    for await(const ev of streamAgent({messages:next,context:await buildContext(value),autoApply,autoRun},controller.signal)){
      if(ev.type==='status'){
        setAgentStatus(ev.text||'Working...');
        setAgentProgress({step:ev.step??0,maxSteps:ev.maxSteps??8});
        if(ev.text)setStatus(ev.text);
      }else if(ev.type==='message'&&ev.text){
        answer+=ev.text;const current=answer;
        setMessages(m=>m.map((v,i)=>i===index?{...v,content:current}:v));
      }else if(ev.type==='tool'&&ev.id){
        setAgentStepsByMessage(s=>({...s,[index]:applyAgentEventStep(s[index]||[],ev)}));
        if(ev.status==='running')setAgentStatus(`Running ${ev.name}...`);
      }else if(ev.type==='command-output'&&ev.text){
        window.dispatchEvent(new CustomEvent('akis-terminal',{detail:{text:ev.text}}));
        if(ev.id)setAgentStepsByMessage(s=>({...s,[index]:(s[index]||[]).map(step=>step.id===ev.id?{...step,output:(step.output||'')+(ev.text||'')}:step)}));
      }else if(ev.type==='approval'&&ev.id){
        setAgentApproval({id:ev.id,title:ev.title||'Approval required',detail:ev.detail||''});
        setAgentStatus('Waiting for approval');
      }else if(ev.type==='file-changed'&&ev.path){
        const changed=ev.path;
        try{
          await refresh();
          if(!live.current.dirty.includes(changed)){
            const r:any=await request('read',{path:changed});
            baseline.current[changed]=r.content;
            setContents(c=>({...c,[changed]:r.content}));
          }
        }catch{}
      }else if(ev.type==='error'){
        throw Error(ev.message||'Agent error');
      }else if(ev.type==='done'){
        setAgentStatus(ev.truncated?'Step limit reached':'Done');
      }
    }
    if(!answer)setMessages(m=>m.map((v,i)=>i===index?{...v,content:'(No summary returned)'}:v));
  }
  async function send(text=prompt,inline=false){
    const value=text.trim();if(!value||busy)return;
    const next:Message[]=[...messages,{role:'user',content:value}];
    setMessages(next);setPrompt('');setBusy(true);
    const controller=new AbortController();streamController.current=controller;setStreaming(true);
    try{
      if(workspaceMode==='agent'&&!inline){
        await runAgent(value,next,controller);
      }else if(mode==='edit'||inline){
        if(welcome||!tabs.length)throw Error('Open a file before using edit mode.');
        const targets=inline?[active]:tabs;
        if(targets.length>12)throw Error('Edit mode supports up to 12 open files.');
        const files=targets.map(p=>({path:p,content:contents[p]??''}));
        const r:any=await request('edit',{instruction:value,files,directories:[...new Set([...tabs.map(p=>p.split('/').slice(0,-1).join('/')),''])]});
        const changes:ProposedChange[]=(r.files||[]).map((f:any)=>({path:f.path,original:files.find(x=>x.path===f.path)?.content??'',modified:f.content,isNew:!!f.isNew}));
        const existing=changes.filter(c=>!c.isNew&&files.some(x=>x.path===c.path&&x.content!==c.modified));
        const created=changes.filter(c=>c.isNew);
        if(existing.length)setPending(existing);
        if(created.length){for(const c of created){await request('save',{path:c.path,content:c.modified,create:true});}await refresh();}
        setMessages([...next,{role:'assistant',content:(r.summary||'Done')+(existing.length?`\n\nReview ${existing.length} proposed file change(s).`:'')+(created.length?`\n\nCreated ${created.length} new file(s).`:'')+(!existing.length&&!created.length?'\n\nNo file changes were proposed.':'')}]);
      }else{
        setMessages([...next,{role:'assistant',content:''}]);
        let answer='';
        for await(const chunk of streamReply(next,await buildContext(value),controller.signal)){
          answer+=chunk;const current=answer;
          setMessages(m=>m.map((v,i)=>i===next.length?{...v,content:current}:v));
        }
        if(!answer)setMessages(m=>m.map((v,i)=>i===next.length?{...v,content:'(No response)'}:v));
      }
    }catch(e:any){
      if(e.name==='AbortError'){setStatus('Response stopped');setAgentStatus('Stopped');}
      else{const msg=e.message||String(e);setMessages(m=>[...m,{role:'assistant',content:'Error: '+msg}]);setStatus(msg);setLogs(l=>l+'\nAI error: '+msg);if(workspaceMode==='agent')setAgentStatus('Error');}
    }finally{streamController.current=null;setStreaming(false);setBusy(false);setAgentApproval(null);}
  }

  function applyReview(changes:ProposedChange[]){
    const valid=changes.filter(c=>contents[c.path]===c.original);
    setContents(c=>({...c,...Object.fromEntries(valid.map(v=>[v.path,v.modified]))}));
    setDirty(d=>Array.from(new Set([...d,...valid.map(v=>v.path)])));
    if(valid.length){setActive(valid[0].path); setWelcome(false); setTabs(t=>Array.from(new Set([...t,...valid.map(v=>v.path)]))); setSuggestion(null);} 
    setPending(null);
    const skipped=changes.length-valid.length;
    setStatus(skipped?`Applied ${valid.length} change(s), skipped ${skipped} changed file(s).`:`Applied ${valid.length} change(s). Save to write files.`);
  }

  function startResize(e:React.PointerEvent){
    if(panelMax)return;
    e.preventDefault();
    const startY=e.clientY,startH=panelHeight;
    const box=center.current?.getBoundingClientRect();
    const maxH=box?box.height-140:600;
    const move=(ev:PointerEvent)=>setPanelHeight(Math.max(130,Math.min(maxH,startH+startY-ev.clientY)));
    const up=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);};
    window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);
  }
  function closeTab(p:string){
    if(dirty.includes(p) && !window.confirm(`"${nameOf(p)}" has unsaved changes. Close it anyway?`)) return;
    const next=tabs.filter(x=>x!==p); setTabs(next);
    if(active===p){const n=next.at(-1)||''; setActive(n); if(!n) setWelcome(true); else setSelectedPath(n);} 
  }

  function renderTree(entries:Entry[],depth=0):React.ReactNode{
    return entries.filter(e=>!filter || e.name.toLowerCase().includes(filter.toLowerCase()) || e.directory).map(e=>{
      const isOpen=open.includes(e.path);
      const isSelected=selectedPath===e.path;
      return <div key={e.path}>
        <div className={'tree-row '+(active===e.path?'selected':'')+(isSelected?' picked':'')} style={{paddingLeft:10+depth*14}} onClick={()=>{setSelectedPath(e.path); if(e.directory) setOpen(o=>o.includes(e.path)?o.filter(x=>x!==e.path):[...o,e.path]); else void selectFile(e.path);}} onDoubleClick={()=>{if(!e.directory) void selectFile(e.path);}}>
          {e.directory ? (isOpen?<ChevronDown size={14}/>:<ChevronRight size={14}/>) : <span className="spacer"/>}
          {e.directory ? (isOpen?<FolderOpen size={16} className="folder-icon"/>:<Folder size={16} className="folder-icon"/>) : <FileIcon name={e.name}/>}
          <span className="tree-name">{e.name}</span>
          {dirty.includes(e.path) && <i className="dot"/>}
        </div>
        {e.directory && isOpen && renderTree(e.children||[],depth+1)}
      </div>;
    });
  }

  const allFiles=flatten(tree).filter(e=>!e.directory);
  const visibleFiles=allFiles.filter(e=>e.path.toLowerCase().includes(filter.toLowerCase()));

  return <main className="shell">
    <DesktopBar workspace={workspace} connected={connected} onAction={action}/>

    <div className="workbench">
      <nav className="rail">
        <button className="rail-active" title="Explorer"><FileText size={20}/></button>
        <button title="Search files" onClick={()=>setSearch(true)}><Search size={20}/></button>
        <button title="Source control / workspace" onClick={()=>{setPanel('Output');setBottom(true);setLogs(l=>l+`\nWorkspace: ${workspaceRoot||workspace}`);}}><GitBranch size={20}/></button>
        <button title="Run / Terminal" onClick={()=>{setPanel('Terminal');setBottom(true);setWelcome(false);}}><Play size={20}/></button>
        <div className="rail-space"/>
        <button title="Settings" onClick={()=>setSettings(true)}><Settings2 size={20}/></button>
        <button title="Help" onClick={()=>{setPanel('Output');setBottom(true);setLogs('Akis Studio\n- Open folder: top-left folder button or welcome screen\n- Quick open: Ctrl+P\n- Save: Ctrl+S\n- Close tab: Ctrl+W\n- Terminal: Ctrl+`\n- AI completion: Ctrl+Alt+Space\n- Configure AI: Settings > AI assistant');}}><CircleHelp size={20}/></button>
      </nav>

      <aside className="explorer">
        <div className="section-head"><span>EXPLORER</span><div className="explorer-actions">
          <button className="small-btn" title="New file" onClick={()=>{setNewName('');setCreateError('');setCreateMode('file');}}><FilePlus2 size={15}/></button>
          <button className="small-btn" title="New folder" onClick={()=>{setNewName('');setCreateError('');setCreateMode('folder');}}><FolderPlus size={15}/></button>
          <button className="small-btn" title="Refresh" onClick={()=>void refresh().then(()=>setStatus('Explorer refreshed')).catch((e:any)=>setStatus(e.message))}><RefreshCw size={15}/></button>
          <button className="small-btn" title="Open workspace folder" onClick={()=>void choose()}><FolderOpen size={15}/></button>
        </div></div>
        <div className="project-head"><ChevronDown size={14}/><strong>{workspace}</strong></div>
        <div className="tree">{tree.length?renderTree(tree):<div className="tree-empty">No files found.</div>}</div>
        <div className="side-actions">
          <button onClick={()=>{if(selectedPath) {setRenameTarget(selectedPath); setRenameName(nameOf(selectedPath));}}} disabled={!selectedPath}><Pencil size={13}/> Rename</button>
          <button onClick={()=>{if(selectedPath) void deleteEntry(selectedPath);}} disabled={!selectedPath}><Trash2 size={13}/> Delete</button>
        </div>
        <div className="side-bottom"><GitBranch size={14}/><span title={workspaceRoot}>{workspaceRoot||'No workspace'}</span></div>
      </aside>

      <section className="center" ref={center} style={{'--editor-font':fontSize+'px','--panel-height':panelHeight+'px'} as React.CSSProperties}>
        <div className="tabs">
          <button className={'home-tab '+(welcome?'home-active':'')} onClick={()=>setWelcome(true)}><House size={15}/> Welcome</button>
          {!welcome && tabs.map(p=><div className={'tab '+(active===p?'tab-active':'')} key={p}>
            <button onClick={()=>void selectFile(p)} title={p}><FileIcon name={p}/><span className="tab-name">{nameOf(p)}</span></button>
            <button className="tab-close" title="Close tab" onClick={()=>closeTab(p)}>{dirty.includes(p)?<i className="dot unsaved"/>:<X size={13}/>}</button>
          </div>)}
          <div className="tab-fill"/>
          {!welcome && active && <button className="small-btn save-tab" title="Save file (Ctrl+S)" onClick={()=>void save()}><Save size={15}/></button>}
          {!welcome && active && <button className="small-btn save-tab" title="AI completion (Ctrl+Alt+Space)" disabled={completing} onClick={()=>void getCompletion()}><Sparkles size={15}/></button>}
        </div>

        {welcome ? <Welcome onOpen={()=>void choose()} onStarter={()=>void openStarter()} onSettings={()=>setSettings(true)} onSearch={()=>setSearch(true)} connected={connected} aiReady={aiReady} recent={recent} onRecent={p=>{if(confirmDiscard()) void switchWorkspace(p);}}/> : <>
          <div className="breadcrumb">{active ? active.split('/').map((part,i,arr)=><span key={i}>{i>0 && <ChevronRight size={13}/>}{i===arr.length-1?<FileCode2 size={14}/>:<Folder size={14}/>}{part}</span>) : 'No file selected'}</div>
          {active ? <div className="editor-area monaco-area">
            <CodeEditor ref={editor} path={active} workspace={workspaceRoot} value={content} fontSize={fontSize}
              onChange={value=>{setSuggestion(null);setContents(c=>({...c,[active]:value}));setDirty(d=>d.includes(active)?d:[...d,active]);}}
              onCursor={(line,column)=>setCursor([line,column])}
              onProblems={setProblems}
              onRequestCompletion={()=>void getCompletion()}
              onAcceptCompletion={acceptCompletion}/>
            {suggestion && suggestion.path===active && <div className="completion-card"><div><Sparkles size={13}/> AI completion ready</div><pre>{suggestion.text.slice(0,500)}</pre><div className="completion-actions"><button onClick={acceptCompletion}>Accept (Tab)</button><button onClick={()=>setSuggestion(null)}>Dismiss</button></div></div>}
          </div> : <div className="empty-editor"><Code2 size={34}/><p>Open a file from the Explorer</p><button className="secondary-action" onClick={()=>setSearch(true)}>Go to file (Ctrl+P)</button></div>}
        </>}

        <div className={'panel '+(panelMax?'panel-max':'')} hidden={welcome && !bottom}>
          <div className="panel-resizer" title="Drag to resize panel" onPointerDown={startResize}/>
          <div className="panel-head">
            <div className="panel-tabs">{(['Output','Problems','Terminal'] as const).map(p=><button key={p} className={panel===p && bottom?'panel-active':''} onClick={()=>{setPanel(p);setBottom(true);setPanelMax(false);}}>{p}{p==='Problems' && <small>{problems.length}</small>}</button>)}</div>
            <div className="panel-right-actions">
              {panel==='Output' && <button className="small-btn" title="Clear output" onClick={()=>setLogs('')}>Clear</button>}
              <button className="small-btn" title="Toggle panel" onClick={()=>{setBottom(v=>!v);setPanelMax(false);}}><ChevronDown size={16} style={{transform:bottom?'none':'rotate(180deg)'}}/></button>
            </div>
          </div>
          {bottom && <div className="panel-content">
            {panel!=='Terminal' && <div className="panel-body">{panel==='Output' ? (logs || 'No output yet.') : (problems.length ? problems.map((m,i)=><button className="problem-row" key={i} onClick={()=>{editor.current?.focusAtLine(m.line,m.column);}}><span className={'sev sev-'+m.severity}/>Ln {m.line}, Col {m.column} — {m.message}</button>) : 'No problems detected in the active file.')}</div>}
            <div className="terminal-holder" hidden={!bottom || panel!=='Terminal'}><TerminalPanel cwd={workspaceRoot} maximized={panelMax} onToggleMaximize={()=>setPanelMax(v=>!v)}/></div>
          </div>}
        </div>
      </section>

      {chat && <aside className={'assistant '+(workspaceMode==='agent'?'agent-on':'')}>
        <div className="assistant-head">
          <div>{workspaceMode==='agent'?<Bot size={17}/>:<Sparkles size={17}/>}<strong>{workspaceMode==='agent'?'Agent':'AI Assistant'}</strong></div>
          <div className="assistant-head-actions">
            <button className="small-btn" title="New chat" onClick={()=>{streamController.current?.abort();setMessages([]);setAgentStepsByMessage({});setAgentApproval(null);setAgentStatus('Ready');setStatus('New chat started');}}><Plus size={15}/></button>
            <button className="small-btn" title="Close assistant" onClick={()=>setChat(false)}><PanelRightClose size={16}/></button>
          </div>
        </div>
        <div className="mode-bar">
          <div className="mode-tabs" role="tablist" aria-label="Assistant mode">
            <button role="tab" aria-selected={workspaceMode==='normal'} className={workspaceMode==='normal'?'active':''} title="Chat and targeted edits (Ctrl+Shift+A to switch)" onClick={()=>switchMode('normal')}><MessageSquare size={13}/> Normal</button>
            <button role="tab" aria-selected={workspaceMode==='agent'} className={workspaceMode==='agent'?'active':''} title="Autonomous tools, file edits and commands (Ctrl+Shift+A to switch)" onClick={()=>switchMode('agent')}><Bot size={13}/> Agent</button>
          </div>
          <span className="mode-caption">{workspaceMode==='agent'?'Tools · edits · terminal':'Ask · edit · review'}</span>
        </div>
        {workspaceMode==='agent' && <div className="agent-controls">
          <div className="agent-control-status"><span className={'agent-dot '+(busy?'busy':'')}/><span title={agentStatus}>{agentStatus}</span><small>{agentProgress.step}/{agentProgress.maxSteps}</small></div>
          <div className="agent-perms">
            <label title="Apply file edits directly (when off, each edit asks for approval)"><input type="checkbox" checked={autoApply} onChange={e=>setAutoApply(e.target.checked)}/> Auto-apply</label>
            <label title="Run terminal commands without asking (when off, each command asks for approval)"><input type="checkbox" checked={autoRun} onChange={e=>setAutoRun(e.target.checked)}/> Auto-run</label>
          </div>
        </div>}
        <div className="chat-body">
          {messages.length===0 ? <div className="welcome-chat">
            <div className="spark-box">{workspaceMode==='agent'?<Bot size={24}/>:<Sparkles size={24}/>}</div>
            <h2>{workspaceMode==='agent'?'Agent mode':'Build with AI'}</h2>
            <p>{workspaceMode==='agent'?'Give the agent a task. It can explore your project, read and edit files, and run workspace commands with your approval.':'Ask about the current file, request refactors, or use Edit mode to propose changes across open files.'}</p>
            <div className="suggestions">
              {(workspaceMode==='agent'?['Inspect the project structure','Add a unit test file and run it','Find and fix issues in the open file','Implement a small feature across files']:['Explain this file','Find bugs or risks','Suggest improvements','Write tests for this file']).map(s=><button key={s} onClick={()=>void send(s)} disabled={busy}><span>{s}</span><ArrowRight size={15}/></button>)}
            </div>
          </div> : messages.map((m,i)=><div className="chat-entry" key={i}>
            <ChatMessage role={m.role} content={m.content} canApply={!welcome && !!active} onApply={applyCode}/>
            {workspaceMode==='agent' && m.role==='assistant' && (agentStepsByMessage[i]?.length || (busy && i===messages.length-1)) && <AgentActivity
              status={i===messages.length-1?agentStatus:'Completed'}
              step={i===messages.length-1?agentProgress.step:(agentStepsByMessage[i]?.length||0)}
              maxSteps={agentProgress.maxSteps}
              steps={agentStepsByMessage[i]||[]}
              approval={busy && i===messages.length-1 ? agentApproval : null}
              busy={busy && i===messages.length-1}
              onApprove={approveAgent}/>}
          </div>)}
          {busy && <div className="thinking"><span className="thinking-dot"/>{workspaceMode==='agent'?'Agent working...':'Thinking...'}</div>}
          <div ref={end}/>
        </div>
        <div className="composer">
          {(mode==='ask'||workspaceMode==='agent') && <><div className="context-tools"><button onClick={()=>setContextPicker(true)}>+ Add context</button><button className={useCodebase?'context-enabled':''} onClick={()=>setUseCodebase(v=>!v)}>Codebase {useCodebase?'on':'off'}</button></div><div className="context-chips">{contextPaths.map(p=><span className="context-chip" key={p}>{nameOf(p)}<button title="Remove context" onClick={()=>setContextPaths(c=>c.filter(x=>x!==p))}><X size={12}/></button></span>)}</div></>}
          <div className="composer-modes">
            {workspaceMode==='normal' ? <div className="mode-switch">{(['ask','edit'] as const).map(m=><button key={m} className={mode===m?'active':''} onClick={()=>setMode(m)}>{m==='ask'?'Ask':'Edit'}</button>)}</div>
              : <span className="agent-tool-badge"><Bot size={13}/> Files · Search · Terminal</span>}
            <span className="composer-meta">{mode==='edit'&&workspaceMode==='normal'?`${tabs.length} open file${tabs.length===1?'':'s'}`:(active?nameOf(active):'No file context')}</span>
          </div>
          <div className="input-box">
            <textarea aria-label="Ask AI assistant" placeholder={workspaceMode==='agent'?'Describe a task — the agent will inspect, edit and verify...':mode==='edit'?'Describe the change you want across open files...':'Ask about your code...'} value={prompt} onChange={e=>{const v=e.target.value;setPrompt(v);if(v.endsWith('@')&&workspaceMode==='normal'&&mode==='ask'){setPrompt(v.slice(0,-1));setContextPicker(true);}}} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void send();}}}/>
            <div className="input-foot">
              <span className="context"><Braces size={13}/>{workspaceMode==='agent'?'Agent':mode==='edit'?'Edit mode':(welcome?'No file':nameOf(active)||'No file')}</span>
              <div className="composer-actions">
                {!aiReady && <button className="tiny-link" onClick={()=>setSettings(true)}>Connect AI</button>}
                <button className="send" disabled={!streaming&&(busy||!prompt.trim())} title={streaming?"Stop response":"Send message"} onClick={()=>streaming?streamController.current?.abort():void send()}>{streaming?<X size={16}/>:<ArrowRight size={16}/>}</button>
              </div>
            </div>
          </div>
          <div className="hint">Enter to send · Shift+Enter for newline · Ctrl+Shift+A mode · Ctrl+P files · Ctrl+` terminal</div>
        </div>
      </aside>}
    </div>

    <footer className="statusbar">
      <span><GitBranch size={13}/> {workspace}</span>
      <button className="status-mode" title="Switch Normal / Agent mode (Ctrl+Shift+A)" onClick={()=>switchMode(workspaceMode==='normal'?'agent':'normal')}>{workspaceMode==='agent'?<Bot size={12}/>:<MessageSquare size={12}/>} {workspaceMode==='agent'?'Agent':'Normal'}</button>
      <span className="status-middle"><Activity size={13}/> {status}</span>
      <span>{connected?'API connected':'API offline'}</span>
      <span>Ln {cursor[0]}, Col {cursor[1]}</span>
      <span>UTF-8</span>
      <span><Braces size={13}/> {welcome?'Workspace':langLabel(active)}</span>
    </footer>

    {palette&&<QuickPicker title="Command palette" items={paletteItems} onPick={id=>action(id as ActionName)} onClose={()=>setPalette(false)}/>}
    {contextPicker&&<QuickPicker title="Add file context" multiple selected={contextPaths} items={allFiles.filter(f=>!['.env','credentials','secrets'].some(n=>f.name.toLowerCase()===n||f.name.toLowerCase().startsWith(n+'.'))).map(f=>({id:f.path,label:f.name,detail:f.path}))} onPick={toggleContext} onClose={()=>setContextPicker(false)}/>}
    {inline&&<div className="overlay" onMouseDown={()=>setInline(false)}><div className="dialog inline-prompt" onMouseDown={e=>e.stopPropagation()}><h3>Inline AI edit</h3><p className="dialog-sub">{active}</p><textarea autoFocus placeholder="Describe the change…" value={inlineText} onChange={e=>setInlineText(e.target.value)}/><div className="dialog-actions"><button onClick={()=>setInline(false)}>Cancel</button><button className="primary-action small-primary" disabled={!inlineText.trim()||busy} onClick={()=>{const v=inlineText;setInline(false);setInlineText('');setChat(true);void send(v,true);}}>Review edit</button></div></div></div>}
    {createMode && <div className="overlay" onMouseDown={()=>setCreateMode(null)}><div className="dialog" role="dialog" aria-modal="true" aria-label="Create item" onMouseDown={e=>e.stopPropagation()}>
      <h3>Create {createMode}</h3>
      <p className="dialog-sub">Location: {parentForCreate() || 'workspace root'}</p>
      <input autoFocus placeholder={createMode==='file'?'filename.ts':'folder-name'} value={newName} onChange={e=>setNewName(e.target.value)} onKeyDown={e=>{if(e.key==='Enter') void createEntry(); if(e.key==='Escape') setCreateMode(null);}}/>
      {createError && <p className="create-error">{createError}</p>}
      <div className="dialog-actions"><button onClick={()=>setCreateMode(null)}>Cancel</button><button className="primary-action small-primary" onClick={()=>void createEntry()}>Create</button></div>
    </div></div>}

    {renameTarget && <div className="overlay" onMouseDown={()=>setRenameTarget(null)}><div className="dialog" role="dialog" aria-modal="true" aria-label="Rename" onMouseDown={e=>e.stopPropagation()}>
      <h3>Rename</h3>
      <p className="dialog-sub">{renameTarget}</p>
      <input autoFocus value={renameName} onChange={e=>setRenameName(e.target.value)} onKeyDown={e=>{if(e.key==='Enter') void renameEntry(); if(e.key==='Escape') setRenameTarget(null);}}/>
      <div className="dialog-actions"><button onClick={()=>setRenameTarget(null)}>Cancel</button><button className="primary-action small-primary" onClick={()=>void renameEntry()}>Rename</button></div>
    </div></div>}

    {pending && <ReviewChanges changes={pending} onClose={()=>setPending(null)} onApply={applyReview}/>}
    {settings && <SettingsDialog onClose={()=>{setSettings(false); request('settings').then((d:any)=>setAiReady(!!d.ready)).catch(()=>{});}} onReady={setAiReady} fontSize={fontSize} onFontSize={n=>{setFontSize(n); try{localStorage.setItem('akis-font-size',String(n));}catch{}}}/>}

    {search && <div className="overlay" onMouseDown={()=>{setSearch(false);setFilter('');}}><div className="dialog command-dialog" onMouseDown={e=>e.stopPropagation()}>
      <div className="dialog-title-row"><Command size={15}/><span>Go to file</span></div>
      <input autoFocus placeholder="Type a file name..." value={filter} onChange={e=>setFilter(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'){setSearch(false);setFilter('');} if(e.key==='Enter' && visibleFiles[0]){void selectFile(visibleFiles[0].path); setSearch(false); setFilter('');}}}/>
      <div className="results">{visibleFiles.length?visibleFiles.slice(0,100).map(e=><button key={e.path} onClick={()=>{void selectFile(e.path);setSearch(false);setFilter('');}}><FileIcon name={e.name}/><span className="result-path">{e.path}</span></button>):<div className="empty-result">No matching files.</div>}</div>
    </div></div>}

    {folderPrompt && <div className="overlay" onMouseDown={()=>setFolderPrompt(false)}><div className="dialog" onMouseDown={e=>e.stopPropagation()}>
      <h3>Open workspace</h3>
      <p className="dialog-sub">Enter an absolute folder path on this machine.</p>
      <input autoFocus placeholder="C:\path\to\project" value={folderPath} onChange={e=>setFolderPath(e.target.value)} onKeyDown={e=>{if(e.key==='Enter') void switchWorkspace(folderPath);}}/>
      <div className="dialog-actions"><button onClick={()=>setFolderPrompt(false)}>Cancel</button><button className="primary-action small-primary" onClick={()=>void switchWorkspace(folderPath)}>Open</button></div>
    </div></div>}
  </main>;
}

