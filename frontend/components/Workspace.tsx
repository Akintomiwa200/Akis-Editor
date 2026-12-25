'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import Welcome from './Welcome';
import DesktopBar,{type ActionName} from './DesktopBar';
import QuickPicker from './QuickPicker';
import {applyAgentEventStep,type AgentStep,type AgentApproval} from './AgentActivity';
import AgentCanvas,{applyAgentEventFile,type AgentChangedFile,type AgentRun} from './AgentCanvas';
import {streamReply} from '../lib/ai-stream';
import {streamAgent,respondAgentApproval} from '../lib/agent-stream';
import SettingsDialog from './SettingsDialog';
import ChatMessage from './ChatMessage';
import ReviewChanges,{type ProposedChange} from './ReviewChanges';
import TerminalPanel from './TerminalPanel';
import EditorGroup from './EditorGroup';
import DiffViewer from './DiffViewer';
import SearchView from './SearchView';
import SourceControlView from './SourceControlView';
import RunView from './RunView';
import type {EditorHandle,Problem} from './CodeEditor';
import {parseSymbols} from '../lib/symbols';
import {Activity, ArrowRight, Bot, Braces, Check, ChevronDown, ChevronRight, CircleHelp, Code2, Columns2, FilePlus2, FileText, Folder, FolderOpen, FolderPlus, GitBranch, House, Layers3, MessageSquare, PanelBottom, PanelLeftClose, PanelRightClose, Pencil, Play, Plus, RefreshCw, Save, Search, Settings2, Sparkles, Trash2, X} from 'lucide-react';

type Entry={name:string;path:string;directory:boolean;children?:Entry[]};
type Message={role:'user'|'assistant';content:string};
type ViewName='explorer'|'search'|'git'|'run';
type DiffState={path:string;original:string;modified:string;staged:boolean;added?:number;removed?:number};
type Completion={path:string;offset:number;text:string};
const api='http://127.0.0.1:3001';
const starter='src/index.ts';

async function request(route:string,body?:unknown){
  const r=await fetch(api+'/'+route,body===undefined?undefined:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await r.json().catch(()=>({message:'Request failed'}));
  if(!r.ok)throw new Error(Array.isArray((data as any).message)?(data as any).message.join(', '):(data as any).message||'Request failed');
  return data;
}
function nameOf(p:string){return p.split('/').at(-1)||p;}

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
  const [suggestion,setSuggestion]=useState<Completion|null>(null);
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
  const [agentStatus,setAgentStatus]=useState('Ready'),[agentProgress,setAgentProgress]=useState({step:0,maxSteps:10});
  const [agentPhase,setAgentPhase]=useState('working');
  const [agentPlan,setAgentPlan]=useState<string[]>([]);
  const [agentModel,setAgentModel]=useState('gpt-4.1');
  const [agentStepsByMessage,setAgentStepsByMessage]=useState<Record<number,AgentStep[]>>({});
  const [agentApproval,setAgentApproval]=useState<AgentApproval|null>(null);
  const [agentRuns,setAgentRuns]=useState<AgentRun[]>([]);
  const [activeRunId,setActiveRunId]=useState(0);
  const [changedFiles,setChangedFiles]=useState<AgentChangedFile[]>([]);
  const [agentSplit,setAgentSplit]=useState(false);
  const [view,setView]=useState<ViewName>('explorer');
  const [sidebar,setSidebar]=useState(true);
  const [outlineOpen,setOutlineOpen]=useState(false);
  const [splitOpen,setSplitOpen]=useState(false);
  const [splitTabs,setSplitTabs]=useState<string[]>([]);
  const [splitActive,setSplitActive]=useState('');
  const [focusedGroup,setFocusedGroup]=useState<0|1>(0);
  const [diff,setDiff]=useState<DiffState|null>(null);
  const [gitVersion,setGitVersion]=useState(0);
  const [searchVersion,setSearchVersion]=useState(0);
  const [gitBranch,setGitBranch]=useState('');
  const [gitChanges,setGitChanges]=useState(0);
  const [hasPnpm,setHasPnpm]=useState(false);
  const [goToLineOpen,setGoToLineOpen]=useState(false);
  const [goToLineText,setGoToLineText]=useState('');
  const streamController=useRef<AbortController|null>(null);
  const currentRunId=useRef(0);
  const baseline=useRef<Record<string,string>>({});
  const live=useRef({tabs,dirty,contents});live.current={tabs,dirty,contents};
  const editor=useRef<EditorHandle>(null);
  const splitEditor=useRef<EditorHandle>(null);
  const center=useRef<HTMLElement>(null);
  const content=contents[active]||'';
  const current=focusedGroup===1?splitActive:active;
  const currentContent=contents[current]||'';
  const currentEditor=focusedGroup===1?splitEditor:editor;

  const bumpGit=useCallback(()=>{setGitVersion(v=>v+1);setSearchVersion(v=>v+1);},[]);

  useEffect(()=>{try{const r=JSON.parse(localStorage.getItem('akis-recent')||'[]');if(Array.isArray(r))setRecent(r.filter((p:unknown)=>typeof p==='string').slice(0,6));}catch{}},[]);
  function remember(p:string){setRecent(old=>{const next=[p,...old.filter(x=>x!==p)].slice(0,6);try{localStorage.setItem('akis-recent',JSON.stringify(next));}catch{}return next;});}
  useEffect(()=>{try{const n=Number(localStorage.getItem('akis-font-size'));if(n>=11&&n<=22)setFontSize(n);}catch{}
    request('settings').then((d:any)=>{setConnected(true);setAiReady(!!d.ready);if(d.model)setAgentModel(d.model);}).catch(()=>{setConnected(false);setAiReady(false);});
  },[]);
  useEffect(()=>{const handle=(e:KeyboardEvent)=>{if(e.key==='Escape'){setPalette(false);setInline(false);setContextPicker(false);setSettings(false);setPending(null);setSearch(false);setFilter('');setCreateMode(null);setFolderPrompt(false);setRenameTarget(null);setGoToLineOpen(false);}};
    window.addEventListener('keydown',handle);return()=>window.removeEventListener('keydown',handle);},[]);
  useEffect(()=>{const open=()=>{setPanel('Terminal');setBottom(true);};window.addEventListener('akis-terminal',open);return()=>window.removeEventListener('akis-terminal',open);},[]);
  useEffect(()=>{endScroll();},[messages,busy]);
  function endScroll(){if(workspaceMode==='normal')requestAnimationFrame(()=>document.querySelector('.assistant .chat-body')?.scrollTo({top:1e9}));}

  async function refresh(select?:string){
    const t:any=await request('tree');
    setTree(t.entries||[]);setWorkspace(t.name||'workspace');setWorkspaceRoot(t.path||'');
    if(select) setSelectedPath(select);
    return t;
  }
  async function refreshGit(){
    try{
      const s:any=await request('git',{action:'status'});
      setGitBranch(s?.repo?s.branch||'':'');
      setGitChanges(s?.repo?(s.staged?.length||0)+(s.unstaged?.length||0)+(s.untracked?.length||0):0);
    }catch{setGitBranch('');setGitChanges(0);}
  }
  useEffect(()=>{if(workspaceRoot)void refreshGit();},[workspaceRoot,gitVersion]);
  async function loadInitial(){
    try{
      const t:any=await refresh();
      setConnected(true);
      try{const s:any=await request('settings');setAiReady(!!s.ready);if(s.model)setAgentModel(s.model);}catch{}
      try{
        const r:any=await request('read',{path:starter});
        baseline.current[starter]=r.content;setContents(c=>({...c,[starter]:r.content}));setTabs([starter]);setActive(starter);setOpen(['src']);setSelectedPath(starter);
        setLogs('Workspace loaded.\nMonaco editor ready.\nInteractive Git Bash terminal is available in the desktop app.');
      }catch{ /* workspace may differ */ }
      try{await request('read',{path:'package.json'});}catch{/* ignore */}
      const entries=flatten(t.entries||[]).map(e=>e.path);
      setHasPnpm(entries.includes('pnpm-lock.yaml'));
      setStatus('Workspace ready');
    }catch{setConnected(false);setStatus('Local service unavailable');setLogs(l=>l+'\nCould not connect to local API on 127.0.0.1:3001.');}
  }
  useEffect(()=>{void loadInitial();},[]);

  function openPath(p:string,group:0|1=focusedGroup){
    setSuggestion(null);setDiff(null);
    if(group===0){setTabs(t=>t.includes(p)?t:[...t,p]);setActive(p);setFocusedGroup(0);}
    else {setSplitTabs(t=>t.includes(p)?t:[...t,p]);setSplitActive(p);setFocusedGroup(1);setSplitOpen(true);}
    setWelcome(false);setSelectedPath(p);setCursor([1,1]);setStatus(p);
    return contents[p]!==undefined ? Promise.resolve() : request('read',{path:p}).then((r:any)=>{
      baseline.current[p]=r.content;setContents(c=>({...c,[p]:r.content}));
    }).catch((e:any)=>setStatus(e.message||String(e)));
  }
  async function selectFile(p:string,line?:number,column?:number){
    await openPath(p);
    if(line)requestAnimationFrame(()=>{const target=focusedGroup===1?splitEditor.current:editor.current;target?.focusAtLine(line,column||1);});
  }
  async function save(file=current){
    if(!file) return;
    if(conflicts.includes(file)&&!window.confirm('This file changed on disk. Overwrite it with your editor version?'))return;
    const value=file===current?currentContent:(contents[file]||'');
    try{await request('save',{path:file,content:value});baseline.current[file]=value;setConflicts(c=>c.filter(p=>p!==file));if(live.current.contents[file]===value)setDirty(d=>d.filter(p=>p!==file));setStatus('Saved '+nameOf(file));setLogs(l=>l+'\nSaved '+file);bumpGit();}
    catch(e:any){setStatus(e.message||String(e));setPanel('Output');setBottom(true);setLogs(l=>l+'\nSave failed: '+(e.message||String(e)));}
  }
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(!(e.ctrlKey||e.metaKey)||e.altKey)return;
      const k=e.key.toLowerCase();
      if(k==='p'){
        e.preventDefault();
        if(e.shiftKey)setPalette(true);
        else if(workspaceMode==='agent')setContextPicker(true);
        else setSearch(true);
      }
      else if(k==='s'){e.preventDefault();void save();}
      else if(k==='w'){e.preventDefault();if(current)closeTab(current);}
      else if(k==='l'){e.preventDefault();focusChat();}
      else if(k==='a'&&e.shiftKey){e.preventDefault();switchMode(workspaceMode==='normal'?'agent':'normal');}
      else if(k==='k'&&!e.shiftKey){e.preventDefault();if(current&&!welcome)setInline(true);}
      else if(k==='f'&&e.shiftKey){e.preventDefault();setSidebar(true);setView('search');}
      else if(k==='g'&&e.shiftKey){e.preventDefault();setSidebar(true);setView('git');}
      else if(k==='d'&&e.shiftKey){e.preventDefault();setSidebar(true);setView('run');}
      else if(k==='e'&&e.shiftKey){e.preventDefault();setSidebar(true);setView('explorer');}
      else if(k==='b'){e.preventDefault();setSidebar(v=>!v);}
      else if(k==='j'){e.preventDefault();setBottom(v=>!v);setPanelMax(false);}
      else if(k==='g'){e.preventDefault();setGoToLineOpen(true);}
      else if(k==='\\'){e.preventDefault();void splitEditorRight();}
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
      if(treeChanged)try{await refresh();bumpGit();}catch{}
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
      if(paths.length||treeChanged)setSearchVersion(v=>v+1);
    }
    source.onmessage=e=>{
      try{const d=JSON.parse(e.data);if(d.type==='connected')return;if(d.type==='watch-error'){setStatus('Live file watching unavailable');return;}
        if(d.path)changed.add(d.path);if(d.type==='rename'||!d.path)structural=true;
        if(timer)clearTimeout(timer);timer=setTimeout(()=>void flush(),400);
      }catch{}
    };
    return()=>{source.close();if(timer)clearTimeout(timer);};
  },[workspaceRoot,bumpGit]);

  function focusChat(){
    if(workspaceMode==='agent')setActiveRunId(0);
    else setChat(true);
    requestAnimationFrame(()=>{const el=workspaceMode==='agent'?document.querySelector('.agent-composer textarea'):document.querySelector<HTMLTextAreaElement>('[aria-label="Ask AI assistant"]');(el as HTMLTextAreaElement|null)?.focus();});
  }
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
      case 'explorer':setSidebar(true);setView('explorer');break;
      case 'searchFiles':setSidebar(true);setView('search');break;
      case 'sourceControl':setSidebar(true);setView('git');break;
      case 'runView':setSidebar(true);setView('run');break;
      case 'palette':setPalette(true);break;
      case 'terminal':setWelcome(false);setPanel('Terminal');setBottom(true);break;
      case 'newTerminal':setWelcome(false);setPanel('Terminal');setBottom(true);window.dispatchEvent(new Event('akis-terminal-new'));break;
      case 'togglePanel':setBottom(v=>!v);setPanelMax(false);break;
      case 'toggleSidebar':setSidebar(v=>!v);break;
      case 'toggleOutline':setOutlineOpen(v=>!v);setSidebar(true);setView('explorer');break;
      case 'splitEditor':void splitEditorRight();break;
      case 'closeSplit':closeSplit();break;
      case 'goToLine':setGoToLineOpen(true);break;
      case 'problems':setPanel('Problems');setBottom(true);break;
      case 'output':setPanel('Output');setBottom(true);break;
      case 'chat':if(workspaceMode==='agent'){setAgentSplit(v=>!v);}else setChat(v=>!v);break;
      case 'normalMode':switchMode('normal');break;
      case 'agentMode':switchMode('agent');break;
      case 'settings':setSettings(true);break;
      case 'welcome':setWelcome(true);break;
      case 'completion':void getCompletion();break;
      case 'inline':if(current&&!welcome)setInline(true);break;
      case 'help':setPanel('Output');setBottom(true);setLogs('Ctrl+Shift+P  Command palette\nCtrl+P  Go to file\nCtrl+Shift+F  Search in files\nCtrl+Shift+G  Source Control\nCtrl+Shift+D  Run and Debug\nCtrl+B  Toggle sidebar\nCtrl+J  Toggle panel\nCtrl+\\  Split editor\nCtrl+G  Go to line\nCtrl+L  Assistant\nCtrl+K  Inline edit\nCtrl+S  Save\nCtrl+Backquote  Terminal\nCtrl+Shift+Backquote  New terminal\nCtrl+Alt+Space  AI completion\nCtrl+Shift+A  Normal / Agent mode');break;
      default:currentEditor.current?.runAction(a);
    }
  }
  const paletteItems:{id:ActionName;label:string;detail?:string}[]=[
    {id:'open',label:'File: Open folder'},{id:'newFile',label:'File: New file'},{id:'newFolder',label:'File: New folder'},
    {id:'save',label:'File: Save',detail:'Ctrl S'},{id:'search',label:'Go: Go to file',detail:'Ctrl P'},{id:'goToLine',label:'Go: Go to line',detail:'Ctrl G'},
    {id:'searchFiles',label:'Search: Find in all files',detail:'Ctrl Shift F'},{id:'sourceControl',label:'View: Source Control',detail:'Ctrl Shift G'},{id:'runView',label:'View: Run and Debug',detail:'Ctrl Shift D'},
    {id:'explorer',label:'View: Explorer',detail:'Ctrl Shift E'},{id:'toggleOutline',label:'View: Toggle symbol outline'},{id:'toggleSidebar',label:'View: Toggle primary sidebar',detail:'Ctrl B'},
    {id:'togglePanel',label:'View: Toggle bottom panel',detail:'Ctrl J'},{id:'splitEditor',label:'View: Split editor right',detail:'Ctrl \\'},{id:'closeSplit',label:'View: Close second editor group'},
    {id:'chat',label:'AI: Toggle assistant / editor split',detail:'Ctrl L'},{id:'normalMode',label:'AI: Normal mode'},{id:'agentMode',label:'AI: Agent mode',detail:'Ctrl Shift A'},{id:'inline',label:'AI: Inline edit',detail:'Ctrl K'},
    {id:'completion',label:'AI: Request completion'},{id:'terminal',label:'Terminal: Toggle terminal',detail:'Ctrl `'},{id:'newTerminal',label:'Terminal: New terminal',detail:'Ctrl Shift `'},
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
      resetWorkspaceState();
      setOpen(['src']);
      setLogs('Starter workspace opened.\n'+(t.path||''));
      remember(t.path||'');
      try{const r:any=await request('read',{path:starter});baseline.current={[starter]:r.content};setContents({[starter]:r.content});setTabs([starter]);setActive(starter);setWelcome(false);setSelectedPath(starter);}catch{}
      bumpGit();setStatus('Starter workspace opened');
    }catch(e:any){setStatus(e.message||String(e));}
  }
  function resetWorkspaceState(){
    baseline.current={};setConflicts([]);setContextPaths([]);setUseCodebase(false);
    setTabs([]);setActive('');setSplitTabs([]);setSplitActive('');setSplitOpen(false);setFocusedGroup(0);setDiff(null);
    setContents({});setDirty([]);setMessages([]);setAgentStepsByMessage({});setAgentApproval(null);setAgentStatus('Ready');
    setAgentRuns([]);setActiveRunId(0);setChangedFiles([]);setAgentPlan([]);setWelcome(true);setPending(null);setProblems([]);
  }
  async function switchWorkspace(p:string){
    const target=p.trim(); if(!target) return;
    try{
      const r:any=await request('workspace',{path:target});
      remember(r.path||target);
      await refresh();
      resetWorkspaceState();setOpen([]);setFolderPrompt(false);
      setLogs(l=>l+'\nOpened workspace: '+(r.path||target));
      setStatus('Opened '+(r.name||target));
      bumpGit();
    }catch(e:any){setStatus(e.message||String(e));}
  }

  async function splitEditorRight(){
    if(splitOpen&&!current){setSplitOpen(false);return;}
    const target=current||active||tabs[0]||'';
    if(target){
      if(contents[target]===undefined){try{const r:any=await request('read',{path:target});baseline.current[target]=r.content;setContents(c=>({...c,[target]:r.content}));}catch{}}
      setSplitTabs(t=>t.includes(target)?t:[...t,target]);setSplitActive(target);setSplitOpen(true);setFocusedGroup(1);setWelcome(false);
    }else setSplitOpen(true);
  }
  function closeSplit(){setSplitOpen(false);setSplitTabs([]);setSplitActive('');setFocusedGroup(0);}

  function parentForCreate(){
    if(!selectedPath) return '';
    const selectedIsDir = !!findEntry(tree,selectedPath)?.directory;
    if(selectedIsDir) return selectedPath;
    const parts=selectedPath.split('/'); parts.pop(); return parts.join('/');
  }
  function findEntry(entries:Entry[],p:string):Entry|null{for(const e of entries){if(e.path===p) return e; if(e.children){const f=findEntry(e.children,p); if(f) return f;}} return null;}
  function flatten(entries:Entry[]):Entry[]{const out:Entry[]=[]; for(const e of entries){out.push(e); if(e.children) out.push(...flatten(e.children));} return out;}
  function revealInExplorer(p:string){setSelectedPath(p);setSidebar(true);setView('explorer');const parts=p.split('/');setOpen(o=>Array.from(new Set([...o,...parts.slice(0,-1).map((_,i)=>parts.slice(0,i+1).join('/'))])));}

  async function createEntry(){
    if(!createMode||!newName.trim()) return;
    try{
      const base=parentForCreate();
      const full=(base?base+'/':'')+newName.trim().replace(/^\/+/, '');
      const r:any=await request('create',{name:full,directory:createMode==='folder'});
      await refresh(r.path);
      if(createMode==='file'){await selectFile(r.path);} else {setOpen(o=>Array.from(new Set([...o,r.path])));}
      setCreateMode(null);setNewName('');setCreateError('');setStatus('Created '+r.path);
      setLogs(l=>l+'\nCreated '+r.path);bumpGit();
    }catch(e:any){setCreateError(e.message||String(e));}
  }
  async function deleteEntry(p:string){
    const entry=findEntry(tree,p); if(!entry) return;
    if(!window.confirm(`Delete ${entry.directory?'folder':'file'} "${nameOf(p)}"?`)) return;
    try{
      await request('delete',{path:p});
      const rem=(x:string)=>x===p||x.startsWith(p+'/');
      setTabs(t=>t.filter(x=>!rem(x)));setSplitTabs(t=>t.filter(x=>!rem(x)));setDirty(d=>d.filter(x=>!rem(x)));
      setContents(c=>{const n={...c}; Object.keys(n).forEach(k=>{if(rem(k)) delete n[k];}); return n;});
      if(rem(active)){const next=tabs.find(x=>!rem(x))||'';setActive(next);if(!next&&!splitActive)setWelcome(true);else setSelectedPath(next||splitActive);}
      if(rem(splitActive))setSplitActive(splitTabs.find(x=>!rem(x))||'');
      await refresh();bumpGit();setStatus('Deleted '+p);setLogs(l=>l+'\nDeleted '+p);
    }catch(e:any){setStatus(e.message||String(e));}
  }
  async function renameEntry(){
    if(!renameTarget||!renameName.trim()) return;
    try{
      const r:any=await request('rename',{path:renameTarget,name:renameName.trim()});
      const oldPath=renameTarget; const newPath=r.path;
      const remap=(p:string)=>p===oldPath?newPath:p.startsWith(oldPath+'/')?newPath+p.slice(oldPath.length):p;
      setTabs(t=>t.map(remap));setSplitTabs(t=>t.map(remap));setDirty(d=>d.map(remap));
      setActive(a=>a?remap(a):a);setSplitActive(a=>a?remap(a):a);setSelectedPath(s=>s?remap(s):s);
      setContents(c=>{const n:Record<string,string>={}; for(const [k,v] of Object.entries(c)) n[remap(k)]=v; return n;});
      setOpen(o=>o.map(remap));setRenameTarget(null);setRenameName('');
      await refresh(newPath);bumpGit();setStatus('Renamed to '+newPath);
    }catch(e:any){setStatus(e.message||String(e));}
  }

  async function getCompletion(){
    if(!current||welcome||completing||!currentEditor.current) return;
    const offset=currentEditor.current.getOffset(), snapshot=currentEditor.current.getValue(), file=current;
    setCompleting(true); setSuggestion(null); setStatus('Requesting AI completion...');
    try{
      const r:any=await request('complete',{before:snapshot.slice(0,offset),after:snapshot.slice(offset)});
      if(currentEditor.current?.getValue()===snapshot && currentEditor.current.getOffset()===offset && r.text){setSuggestion({path:file,offset,text:r.text}); setStatus('Completion ready. Press Tab to accept.');}
      else if(!r.text) setStatus('No completion returned');
    }catch(e:any){setStatus(e.message||String(e)); setBottom(true); setPanel('Output'); setLogs(l=>l+'\n'+(e.message||String(e)));}
    finally{setCompleting(false);}
  }
  function acceptCompletion(){
    if(!suggestion||suggestion.path!==current||currentEditor.current?.getOffset()!==suggestion.offset) return false;
    const {offset,text}=suggestion;const file=current;
    setContents(c=>({...c,[file]:(c[file]||'').slice(0,offset)+text+(c[file]||'').slice(offset)}));
    setDirty(d=>d.includes(file)?d:[...d,file]); setSuggestion(null); setStatus('Completion inserted');
    requestAnimationFrame(()=>currentEditor.current?.focusAt(offset+text.length));
    return true;
  }
  function applyCode(code:string){if(!current) return;setContents(c=>({...c,[current]:code}));setDirty(d=>d.includes(current)?d:[...d,current]);setWelcome(false);setStatus('Suggestion applied. Save to write changes.');}

  async function buildContext(query:string){
    const parts:string[]=[];
    if(!welcome&&current)parts.push('File: '+current+'\n'+currentContent);
    for(const p of contextPaths){
      if(p===current&&!welcome)continue;
      const value=contents[p]??(await request('read',{path:p})).content;
      parts.push('File: '+p+'\n'+value);
    }
    if(useCodebase){
      const result:any=await request('context',{query});
      for(const f of result.files||[])if(!contextPaths.includes(f.path)&&f.path!==current)parts.push('Search result: '+f.path+'\n'+f.content);
    }
    return parts.join('\n\n').slice(0,60000);
  }

  function approveAgent(id:string,approved:boolean,scope:'once'|'kind'|'all'='once'){
    const kind=agentApproval?.kind;
    setAgentApproval(null);
    setAgentStatus(approved?'Running approved action...':'Action denied');
    if(approved&&scope!=='once'){
      if(kind==='command')setAutoRun(true);
      else if(kind==='edit')setAutoApply(true);
    }
    void respondAgentApproval(id,approved,scope).catch((e:any)=>setStatus(e.message||String(e)));
  }
  function finishRun(id:number,status:'done'|'error'|'stopped',duration?:number){
    setAgentRuns(runs=>runs.map(r=>r.id===id?{...r,status,durationMs:duration}:r));
  }
  async function runAgent(value:string,next:Message[],controller:AbortController){
    const index=next.length;
    const runId=Date.now();currentRunId.current=runId;
    setMessages([...next,{role:'assistant',content:''}]);
    setAgentStatus('Planning…');setAgentPhase('planning');setAgentProgress({step:0,maxSteps:10});setAgentApproval(null);setAgentPlan([]);
    setAgentRuns(r=>[...r,{id:runId,prompt:value,status:'running',startedAt:runId,steps:0,changed:[],model:agentModel}]);
    setActiveRunId(0);
    setAgentStepsByMessage(s=>({...s,[index]:[]}));
    let answer='';
    try{
      for await(const ev of streamAgent({messages:next,context:await buildContext(value),autoApply,autoRun},controller.signal)){
        if(ev.type==='plan'){
          setAgentPlan(ev.steps||[]);
        }else if(ev.type==='status'){
          setAgentStatus(ev.text||'Working...');setAgentPhase(ev.phase||'working');
          setAgentProgress({step:ev.step??0,maxSteps:ev.maxSteps??10});
          if(ev.text)setStatus(ev.text);
        }else if(ev.type==='message'&&ev.text){
          answer+=ev.text;const currentAnswer=answer;
          setMessages(m=>m.map((v,i)=>i===index?{...v,content:currentAnswer}:v));
        }else if(ev.type==='tool'&&ev.id){
          setAgentStepsByMessage(s=>({...s,[index]:applyAgentEventStep(s[index]||[],ev)}));
          if(ev.status==='running')setAgentStatus(`Running ${String(ev.name||'tool').replaceAll('_',' ')}…`);
          if(ev.status==='done'||ev.status==='error')setAgentRuns(r=>r.map(x=>x.id===runId?{...x,steps:x.steps+1}:x));
        }else if(ev.type==='command-output'&&ev.text){
          window.dispatchEvent(new CustomEvent('akis-terminal',{detail:{text:ev.text}}));
          if(ev.id)setAgentStepsByMessage(s=>({...s,[index]:(s[index]||[]).map(step=>step.id===ev.id?{...step,output:(step.output||'')+(ev.text||'')}:step)}));
        }else if(ev.type==='approval'&&ev.id){
          setAgentApproval({id:ev.id,title:ev.title||'Approval required',detail:ev.detail||'',kind:ev.kind,path:ev.path,command:ev.command,diff:ev.diff,added:ev.added,removed:ev.removed,created:ev.created});
          setAgentStatus('Waiting for approval');
        }else if(ev.type==='file-changed'&&ev.path){
          const changed=ev.path;
          setChangedFiles(files=>applyAgentEventFile(runId,ev,files));
          setAgentRuns(r=>r.map(x=>x.id===runId?{...x,changed:Array.from(new Set([...x.changed,changed]))}:x));
          try{
            await refresh(changed);
            if(!live.current.dirty.includes(changed)){
              const r:any=await request('read',{path:changed});
              baseline.current[changed]=r.content;
              setContents(c=>({...c,[changed]:r.content}));
            }
            bumpGit();
          }catch{}
        }else if(ev.type==='error'){
          finishRun(runId,'error');
          throw Error(ev.message||'Agent error');
        }else if(ev.type==='done'){
          finishRun(runId,ev.truncated?'done':'done',ev.durationMs);
          setAgentStatus(ev.truncated?'Step limit reached':'Done');setAgentPhase('done');
        }
      }
    }catch(e:any){
      if(e.name==='AbortError'){finishRun(runId,'stopped');setAgentStatus('Stopped');throw e;}
      throw e;
    }
    if(!answer)setMessages(m=>m.map((v,i)=>i===index?{...v,content:'(No summary returned)'}:v));
  }
  async function revertAgentFile(file:AgentChangedFile){
    if(!window.confirm(`Revert "${file.path}" to its state before the agent edited it?`))return;
    try{
      await request('revert',{path:file.path,content:file.original,isNew:file.created});
      setChangedFiles(files=>files.filter(f=>!(f.path===file.path&&f.runId===file.runId)));
      setAgentRuns(r=>r.map(x=>x.id===file.runId?{...x,changed:x.changed.filter(p=>p!==file.path)}:x));
      if(file.created){
        setTabs(t=>t.filter(p=>p!==file.path));setSplitTabs(t=>t.filter(p=>p!==file.path));
        setContents(c=>{const n={...c};delete n[file.path];return n;});
        if(current===file.path){setActive(tabs.find(p=>p!==file.path)||'');setSplitActive(splitTabs.find(p=>p!==file.path)||'');}
      }else{
        baseline.current[file.path]=file.original;
        setContents(c=>({...c,[file.path]:file.original}));
        setDirty(d=>d.filter(p=>p!==file.path));
      }
      await refresh();bumpGit();setStatus('Reverted '+file.path);
    }catch(e:any){setStatus(e.message||String(e));}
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
        const targets=inline?[current]:tabs;
        if(targets.length>12)throw Error('Edit mode supports up to 12 open files.');
        const files=targets.map(p=>({path:p,content:contents[p]??''}));
        const r:any=await request('edit',{instruction:value,files,directories:[...new Set([...tabs.map(p=>p.split('/').slice(0,-1).join('/')),''])]});
        const changes:ProposedChange[]=(r.files||[]).map((f:any)=>({path:f.path,original:files.find(x=>x.path===f.path)?.content??'',modified:f.content,isNew:!!f.isNew}));
        const existing=changes.filter(c=>!c.isNew&&files.some(x=>x.path===c.path&&x.content!==c.modified));
        const created=changes.filter(c=>c.isNew);
        if(existing.length)setPending(existing);
        if(created.length){for(const c of created){await request('save',{path:c.path,content:c.modified,create:true});}await refresh();bumpGit();}
        setMessages([...next,{role:'assistant',content:(r.summary||'Done')+(existing.length?`\n\nReview ${existing.length} proposed file change(s).`:'')+(created.length?`\n\nCreated ${created.length} new file(s).`:'')+(!existing.length&&!created.length?'\n\nNo file changes were proposed.':'')}]);
      }else{
        setMessages([...next,{role:'assistant',content:''}]);
        let answer='';
        for await(const chunk of streamReply(next,await buildContext(value),controller.signal)){
          answer+=chunk;const currentAnswer=answer;
          setMessages(m=>m.map((v,i)=>i===next.length?{...v,content:currentAnswer}:v));
        }
        if(!answer)setMessages(m=>m.map((v,i)=>i===next.length?{...v,content:'(No response)'}:v));
      }
    }catch(e:any){
      if(e.name==='AbortError'){setStatus('Response stopped');setAgentStatus('Stopped');finishRun(currentRunId.current,'stopped');}
      else{const msg=e.message||String(e);setMessages(m=>[...m,{role:'assistant',content:'Error: '+msg}]);setStatus(msg);setLogs(l=>l+'\nAI error: '+msg);if(workspaceMode==='agent'){setAgentStatus('Error');finishRun(currentRunId.current,'error');}}
    }finally{streamController.current=null;setStreaming(false);setBusy(false);setAgentApproval(null);}
  }

  function applyReview(changes:ProposedChange[]){
    const valid=changes.filter(c=>contents[c.path]===c.original);
    setContents(c=>({...c,...Object.fromEntries(valid.map(v=>[v.path,v.modified]))}));
    setDirty(d=>Array.from(new Set([...d,...valid.map(v=>v.path)])));
    if(valid.length){setActive(valid[0].path);setTabs(t=>Array.from(new Set([...t,...valid.map(v=>v.path)])));setFocusedGroup(0);setWelcome(false);setSuggestion(null);}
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
  function closeFromGroup(group:0|1,p:string){
    const list=group===0?tabs:splitTabs;
    if(dirty.includes(p)&&!window.confirm(`"${nameOf(p)}" has unsaved changes. Close it anyway?`))return;
    const next=list.filter(x=>x!==p);
    if(group===0){setTabs(next);if(active===p){const n=next.at(-1)||splitActive;setActive(n);if(!n&&!splitOpen)setWelcome(true);else setSelectedPath(n);}}
    else {setSplitTabs(next);if(splitActive===p){const n=next.at(-1)||'';setSplitActive(n);if(!n)setSplitOpen(false);}}
  }
  function closeTab(p:string){
    if(splitOpen&&splitTabs.includes(p)&&(focusedGroup===1||!tabs.includes(p)))closeFromGroup(1,p);
    else closeFromGroup(0,p);
  }
  function closeMany(paths:string[]){
    const toClose=new Set(paths);
    for(const p of paths){if(dirty.includes(p)&&!window.confirm(`"${nameOf(p)}" has unsaved changes. Close it anyway?`))return;}
    if(focusedGroup===1){const next=splitTabs.filter(x=>!toClose.has(x));setSplitTabs(next);if(toClose.has(splitActive)){setSplitActive(next.at(-1)||'');if(!next.length)setSplitOpen(false);}}
    else {const next=tabs.filter(x=>!toClose.has(x));setTabs(next);if(toClose.has(active)){setActive(next.at(-1)||'');if(!next.length&&!splitOpen)setWelcome(true);}}
  }

  async function openDiff(path:string,staged:boolean){
    try{
      const r:any=await request('git',{action:'diff',path,staged});
      const lines=String(r.diff||'').split(/\r?\n/);
      const added=lines.filter(l=>l.startsWith('+')&&!l.startsWith('+++')).length;
      const removed=lines.filter(l=>l.startsWith('-')&&!l.startsWith('---')).length;
      setDiff({path:r.path,original:r.original||'',modified:r.modified||'',staged,added,removed});
      setWelcome(false);
    }catch(e:any){setStatus(e.message||String(e));}
  }

  function renderTree(entries:Entry[],depth=0):React.ReactNode{
    return entries.filter(e=>!filter || e.name.toLowerCase().includes(filter.toLowerCase()) || e.directory).map(e=>{
      const isOpen=open.includes(e.path);
      return <div key={e.path}>
        <div className={'tree-row '+(current===e.path?'selected':'')+(selectedPath===e.path?' picked':'')} style={{paddingLeft:10+depth*14}} onClick={()=>{setSelectedPath(e.path); if(e.directory) setOpen(o=>o.includes(e.path)?o.filter(x=>x!==e.path):[...o,e.path]); else void selectFile(e.path);}} onDoubleClick={()=>{if(!e.directory) void selectFile(e.path);}}>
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
  const outlineSymbols=parseSymbols(currentContent,current);
  const showWelcome=welcome&&workspaceMode==='normal';

  const normalEditor=<EditorGroup groupIndex={0} tabs={tabs} active={active} dirty={dirty} contents={contents}
    workspace={workspaceRoot} fontSize={fontSize} focused={focusedGroup===0&&!diff} suggestion={suggestion}
    canSplit={!splitOpen} welcome={showWelcome} editorRef={editor}
    onFocus={()=>setFocusedGroup(0)} onSelect={p=>void selectFile(p)} onClose={closeTab} onCloseMany={closeMany}
    onSave={()=>void save()} onChange={v=>{setSuggestion(null);setContents(c=>({...c,[current]:v}));setDirty(d=>d.includes(current)?d:[...d,current]);}}
    onCursor={(line,column)=>setCursor([line,column])} onProblems={setProblems}
    onRequestCompletion={()=>void getCompletion()} onAcceptCompletion={acceptCompletion}
    onDismissCompletion={()=>setSuggestion(null)}
    onSplit={()=>void splitEditorRight()} onReveal={revealInExplorer} onWelcome={()=>setWelcome(true)}
    onCopyPath={p=>void navigator.clipboard?.writeText(p).then(()=>setStatus('Copied '+p))}
    completing={completing}/>;

  const secondEditor=splitOpen?<EditorGroup groupIndex={1} tabs={splitTabs} active={splitActive} dirty={dirty} contents={contents}
    workspace={workspaceRoot} fontSize={fontSize} focused={focusedGroup===1&&!diff} suggestion={suggestion}
    canSplit={false} welcome={false} editorRef={splitEditor} onCloseGroup={closeSplit}
    onFocus={()=>setFocusedGroup(1)} onSelect={p=>void selectFile(p)} onClose={closeTab} onCloseMany={closeMany}
    onSave={()=>void save()} onChange={v=>{setSuggestion(null);setContents(c=>({...c,[current]:v}));setDirty(d=>d.includes(current)?d:[...d,current]);}}
    onCursor={(line,column)=>setCursor([line,column])} onProblems={setProblems}
    onRequestCompletion={()=>void getCompletion()} onAcceptCompletion={acceptCompletion}
    onDismissCompletion={()=>setSuggestion(null)}
    onSplit={closeSplit} onReveal={revealInExplorer} onWelcome={()=>setWelcome(true)}
    onCopyPath={p=>void navigator.clipboard?.writeText(p).then(()=>setStatus('Copied '+p))}
    completing={completing}/>:null;

  return <main className="shell">
    <DesktopBar workspace={workspace} connected={connected} onAction={action}/>

    <div className="workbench">
      <nav className="rail">
        <button className={sidebar&&view==='explorer'?'rail-active':''} title="Explorer (Ctrl+Shift+E)" onClick={()=>{setSidebar(true);setView('explorer');}}><FileText size={20}/></button>
        <button className={sidebar&&view==='search'?'rail-active':''} title="Search in files (Ctrl+Shift+F)" onClick={()=>{setSidebar(true);setView('search');}}><Search size={20}/></button>
        <button className={sidebar&&view==='git'?'rail-active':''} title="Source Control (Ctrl+Shift+G)" onClick={()=>{setSidebar(true);setView('git');}}><GitBranch size={20}/>{gitChanges>0&&<i className="rail-badge">{gitChanges}</i>}</button>
        <button className={sidebar&&view==='run'?'rail-active':''} title="Run and Debug (Ctrl+Shift+D)" onClick={()=>{setSidebar(true);setView('run');}}><Play size={20}/></button>
        <div className="rail-space"/>
        {workspaceMode==='normal'&&<button className={chat?'rail-active':''} title="AI Assistant (Ctrl+L)" onClick={()=>setChat(v=>!v)}><Sparkles size={20}/></button>}
        <button title="Settings" onClick={()=>setSettings(true)}><Settings2 size={20}/></button>
        <button title="Keyboard shortcuts" onClick={()=>action('help')}><CircleHelp size={20}/></button>
      </nav>

      {sidebar && <aside className="explorer">
        {view==='explorer' && <>
          <div className="section-head"><span>EXPLORER</span><div className="explorer-actions">
            <button className="small-btn" title="New file" onClick={()=>{setNewName('');setCreateError('');setCreateMode('file');}}><FilePlus2 size={15}/></button>
            <button className="small-btn" title="New folder" onClick={()=>{setNewName('');setCreateError('');setCreateMode('folder');}}><FolderPlus size={15}/></button>
            <button className="small-btn" title="Refresh" onClick={()=>void refresh().then(()=>{bumpGit();setStatus('Explorer refreshed');}).catch((e:any)=>setStatus(e.message))}><RefreshCw size={15}/></button>
            <button className="small-btn" title="Collapse sidebar (Ctrl+B)" onClick={()=>setSidebar(false)}><PanelLeftClose size={15}/></button>
          </div></div>
          <div className="project-head" onContextMenu={e=>{e.preventDefault();revealInExplorer('');}}><ChevronDown size={14}/><strong>{workspace}</strong></div>
          <div className="tree">{tree.length?renderTree(tree):<div className="tree-empty">No files found.</div>}</div>
          {createMode && <div className="side-input"><input autoFocus aria-label={createMode==='file'?'New file name':'New folder name'} placeholder={createMode==='file'?'file name.ts':'folder name'} value={newName} onChange={e=>setNewName(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void createEntry();}}/>
            <button onClick={()=>void createEntry()}>Create</button><button onClick={()=>setCreateMode(null)}><X size={13}/></button>{createError&&<small className="side-error">{createError}</small>}</div>}
          {renameTarget && <div className="side-input"><input autoFocus aria-label="Rename" value={renameName} onChange={e=>setRenameName(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void renameEntry();}}/>
            <button onClick={()=>void renameEntry()}>Rename</button><button onClick={()=>setRenameTarget(null)}><X size={13}/></button></div>}
          <div className="tree-filter"><input aria-label="Filter files" placeholder="Filter files…" value={filter} onChange={e=>setFilter(e.target.value)}/>{filter&&<small>{visibleFiles.length} files</small>}</div>
          <div className="side-actions">
            <button onClick={()=>{if(selectedPath) {setRenameTarget(selectedPath); setRenameName(nameOf(selectedPath));}}} disabled={!selectedPath}><Pencil size={13}/> Rename</button>
            <button onClick={()=>{if(selectedPath) void deleteEntry(selectedPath);}} disabled={!selectedPath}><Trash2 size={13}/> Delete</button>
          </div>
          {outlineOpen && <div className="outline-panel">
            <div className="outline-head" onClick={()=>setOutlineOpen(false)}><span>OUTLINE</span><small>{outlineSymbols.length}</small><ChevronDown size={13}/></div>
            <div className="outline-list">{outlineSymbols.length?outlineSymbols.map((s,i)=><button key={i} className="outline-item" style={{paddingLeft:10+(s.kind==='method'?14:0)}} onClick={()=>void selectFile(current,s.line,s.column)} title={`${s.name} · line ${s.line}`}><span className={'sym sym-'+s.kind}/>{s.name}<small>{s.line}</small></button>):<div className="side-empty">No symbols in active file.</div>}</div>
          </div>}
          <div className="side-bottom"><GitBranch size={14}/><span title={workspaceRoot}>{workspaceRoot||'No workspace'}</span></div>
        </>}
        {view==='search' && <SearchView version={searchVersion} onOpen={(p,line,column)=>void selectFile(p,line,column)} onChanged={paths=>{for(const p of paths){delete baseline.current[p];setContents(c=>{const n={...c};delete n[p];return n;});}void refresh();bumpGit();}}/>}
        {view==='git' && <SourceControlView version={gitVersion} onOpenDiff={(p,staged)=>void openDiff(p,staged)} onOpenFile={p=>void selectFile(p)} onChanged={bumpGit}/>}
        {view==='run' && <RunView cwd={workspaceRoot} hasPnpm={hasPnpm} onOpenFile={p=>void selectFile(p)} onTerminal={()=>action('terminal')}/>}
      </aside>}

      <section className={'center '+(workspaceMode==='agent'?'agent-center':'')} ref={center} style={{'--editor-font':fontSize+'px','--panel-height':panelHeight+'px'} as React.CSSProperties}>
        {workspaceMode==='agent' ? <div className={'agent-workspace '+(agentSplit?'with-editor':'')}>
          <AgentCanvas
            messages={messages} prompt={prompt} onPromptChange={setPrompt}
            stepsByMessage={agentStepsByMessage} approval={agentApproval} busy={busy}
            status={agentStatus} progress={agentProgress} plan={agentPlan} model={agentModel} aiReady={aiReady}
            runs={agentRuns} selectedRun={activeRunId||null} onSelectRun={id=>setActiveRunId(id||0)}
            changedFiles={changedFiles} onOpenFile={p=>{if(!agentSplit)setAgentSplit(true);void selectFile(p);}} onRevertFile={f=>void revertAgentFile(f)}
            autoApply={autoApply} autoRun={autoRun} onSetAutoApply={setAutoApply} onSetAutoRun={setAutoRun}
            onApprove={approveAgent} onSend={text=>void send(text)} onStop={()=>streamController.current?.abort()}
            onNewTask={()=>{streamController.current?.abort();setMessages([]);setAgentStepsByMessage({});setAgentApproval(null);setAgentStatus('Ready');setAgentPlan([]);setActiveRunId(0);setStatus('New agent task');}}
            contextPaths={contextPaths} useCodebase={useCodebase} onToggleContextIds={toggleContext}
            onToggleCodebase={()=>setUseCodebase(v=>!v)} onOpenContextPicker={()=>setContextPicker(true)}
            onRemoveContext={p=>setContextPaths(c=>c.filter(x=>x!==p))}
            editorVisible={agentSplit} onToggleEditor={()=>setAgentSplit(v=>!v)}
            onSwitchMode={switchMode} onApplyCode={applyCode} hasFile={!!current} onSettings={()=>setSettings(true)}/>
          {agentSplit && <div className="agent-editor-pane">
            {diff ? <DiffViewer path={diff.path} original={diff.original} modified={diff.modified} staged={diff.staged} added={diff.added} removed={diff.removed} fontSize={fontSize} onClose={()=>setDiff(null)}/>
              : <div className="editor-group-wrap">{normalEditor}{secondEditor}</div>}
          </div>}
        </div> : showWelcome ? <Welcome onOpen={()=>void choose()} onStarter={()=>void openStarter()} onSettings={()=>setSettings(true)} onSearch={()=>action('searchFiles')} connected={connected} aiReady={aiReady} recent={recent} onRecent={p=>{if(confirmDiscard()) void switchWorkspace(p);}}/>
        : <div className="editor-split">
          {diff ? <div className="editor-group-wrap diff-wrap">
            <DiffViewer path={diff.path} original={diff.original} modified={diff.modified} staged={diff.staged} added={diff.added} removed={diff.removed} fontSize={fontSize} onClose={()=>setDiff(null)}/></div>
            : <div className="editor-group-wrap">{normalEditor}{secondEditor}</div>}
        </div>}

        <div className={'panel '+(panelMax?'panel-max':'')} hidden={showWelcome && !bottom}>
          <div className="panel-resizer" title="Drag to resize panel" onPointerDown={startResize}/>
          <div className="panel-head">
            <div className="panel-tabs">{(['Output','Problems','Terminal'] as const).map(p=><button key={p} className={panel===p && bottom?'panel-active':''} onClick={()=>{setPanel(p);setBottom(true);setPanelMax(false);}}>{p}{p==='Problems' && <small>{problems.length}</small>}</button>)}</div>
            <div className="panel-right-actions">
              {panel==='Output' && <button className="small-btn" title="Clear output" onClick={()=>setLogs('')}>Clear</button>}
              <button className="small-btn" title="Toggle panel (Ctrl+J)" onClick={()=>{setBottom(v=>!v);setPanelMax(false);}}><ChevronDown size={16} style={{transform:bottom?'none':'rotate(180deg)'}}/></button>
            </div>
          </div>
          {bottom && <div className="panel-content">
            {panel!=='Terminal' && <div className="panel-body">{panel==='Output' ? (logs || 'No output yet.') : (problems.length ? problems.map((m,i)=><button className="problem-row" key={i} onClick={()=>{currentEditor.current?.focusAtLine(m.line,m.column);}}><span className={'sev sev-'+m.severity}/>Ln {m.line}, Col {m.column} — {m.message}</button>) : 'No problems detected in the active file.')}</div>}
            <div className="terminal-holder" hidden={!bottom || panel!=='Terminal'}><TerminalPanel cwd={workspaceRoot} maximized={panelMax} onToggleMaximize={()=>setPanelMax(v=>!v)}/></div>
          </div>}
        </div>
      </section>

      {workspaceMode==='normal' && chat && <aside className="assistant">
        <div className="assistant-head">
          <div>{<Sparkles size={17}/>}<strong>AI Assistant</strong></div>
          <div className="assistant-head-actions">
            <button className="small-btn" title="New chat" onClick={()=>{streamController.current?.abort();setMessages([]);setAgentStepsByMessage({});setAgentApproval(null);setAgentStatus('Ready');setStatus('New chat started');}}><Plus size={15}/></button>
            <button className="small-btn" title="Close assistant" onClick={()=>setChat(false)}><PanelRightClose size={16}/></button>
          </div>
        </div>
        <div className="mode-bar">
          <div className="mode-tabs" role="tablist" aria-label="Assistant mode">
            <button role="tab" aria-selected={true} className="active" onClick={()=>switchMode('normal')}><MessageSquare size={13}/> Normal</button>
            <button role="tab" aria-selected={false} onClick={()=>switchMode('agent')}><Bot size={13}/> Agent</button>
          </div>
          <span className="mode-caption">Ask · edit · review</span>
        </div>
        <div className="chat-body">
          {messages.length===0 ? <div className="welcome-chat">
            <div className="spark-box"><Sparkles size={24}/></div>
            <h2>Build with AI</h2>
            <p>Ask about the current file, request refactors, or use Edit mode to propose changes across open files. Switch to Agent mode for autonomous multi-file work.</p>
            <div className="suggestions">
              {['Explain this file','Find bugs or risks','Suggest improvements','Write tests for this file'].map(s=><button key={s} onClick={()=>void send(s)} disabled={busy}><span>{s}</span><ArrowRight size={15}/></button>)}
            </div>
          </div> : messages.map((m,i)=><div className="chat-entry" key={i}>
            <ChatMessage role={m.role} content={m.content} canApply={!welcome&&!!current} onApply={applyCode}/>
          </div>)}
          {busy && <div className="thinking"><span className="thinking-dot"/>Thinking...</div>}
        </div>
        <div className="composer">
          {(mode==='ask') && <><div className="context-tools"><button onClick={()=>setContextPicker(true)}>+ Add context</button><button className={useCodebase?'context-enabled':''} onClick={()=>setUseCodebase(v=>!v)}>Codebase {useCodebase?'on':'off'}</button></div><div className="context-chips">{contextPaths.map(p=><span className="context-chip" key={p}>{nameOf(p)}<button title="Remove context" onClick={()=>setContextPaths(c=>c.filter(x=>x!==p))}><X size={12}/></button></span>)}</div></>}
          <div className="composer-modes">
            <div className="mode-switch">{(['ask','edit'] as const).map(m=><button key={m} className={mode===m?'active':''} onClick={()=>setMode(m)}>{m==='ask'?'Ask':'Edit'}</button>)}</div>
            <span className="composer-meta">{mode==='edit'?`${tabs.length} open file${tabs.length===1?'':'s'}`:current?nameOf(current):'No file context'}</span>
          </div>
          <div className="input-box">
            <textarea aria-label="Ask AI assistant" placeholder={mode==='edit'?'Describe the change you want across open files...':'Ask about your code...'} value={prompt} onChange={e=>{const v=e.target.value;setPrompt(v);if(v.endsWith('@')&&mode==='ask'){setPrompt(v.slice(0,-1));setContextPicker(true);}}} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void send();}}}/>
            <div className="input-foot">
              <span className="context"><Braces size={13}/>{mode==='edit'?'Edit mode':(welcome?'No file':nameOf(current)||'No file')}</span>
              <div className="composer-actions">
                {!aiReady && <button className="tiny-link" onClick={()=>setSettings(true)}>Connect AI</button>}
                <button className="send" disabled={!streaming&&(busy||!prompt.trim())} title={streaming?"Stop response":"Send message"} onClick={()=>streaming?streamController.current?.abort():void send()}>{streaming?<X size={16}/>:<ArrowRight size={16}/>}</button>
              </div>
            </div>
          </div>
          <div className="hint">Enter to send · Shift+Enter for newline · Ctrl+Shift+A Agent mode</div>
        </div>
      </aside>}
    </div>

    <footer className="statusbar">
      <button title="Source Control" onClick={()=>action('sourceControl')}><GitBranch size={13}/> {gitBranch||workspace}{gitChanges>0?` · ${gitChanges}`:''}</button>
      <button className="status-mode" title="Switch Normal / Agent mode (Ctrl+Shift+A)" onClick={()=>switchMode(workspaceMode==='normal'?'agent':'normal')}>{workspaceMode==='agent'?<Bot size={12}/>:<MessageSquare size={12}/>} {workspaceMode==='agent'?'Agent':'Normal'}</button>
      <span className="status-middle" title={status}>{status}</span>
      <button title="Problems" onClick={()=>action('problems')}><CircleHelp size={12}/> {problems.length} problem{problems.length===1?'':'s'}</button>
      <button title="Go to line (Ctrl+G)" onClick={()=>setGoToLineOpen(true)}>Ln {cursor[0]}, Col {cursor[1]}</button>
      <button title="Toggle symbol outline" onClick={()=>{setOutlineOpen(v=>!v);setSidebar(true);setView('explorer');}}><Layers3 size={12}/> {outlineSymbols.length} symbols</button>
      <button title="Toggle terminal (Ctrl+`)" onClick={()=>action('terminal')}><PanelBottom size={12}/> Terminal</button>
      {!sidebar&&<button title="Show sidebar (Ctrl+B)" onClick={()=>setSidebar(true)}><PanelLeftClose size={12}/> Sidebar</button>}
      <span>UTF-8</span>
      <button title="Split editor (Ctrl+\)" onClick={()=>void splitEditorRight()}><Columns2 size={12}/> {splitOpen?'2 groups':'1 group'}</button>
    </footer>

    {search && <div className="overlay" onMouseDown={()=>setSearch(false)}><div className="dialog" onMouseDown={e=>e.stopPropagation()}>
      <h3>Go to file</h3><div className="dialog-sub">Type a path in the workspace to open it.</div>
      <input autoFocus placeholder="Search files by name…" value={filter} onChange={e=>setFilter(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&visibleFiles[0]){void selectFile(visibleFiles[0].path);setSearch(false);}}}/>
      <div className="results">{visibleFiles.slice(0,12).map(e=><button key={e.path} onClick={()=>{void selectFile(e.path);setSearch(false);}}><FileIcon name={e.name}/><span className="result-path">{e.path}</span></button>)}{!visibleFiles.length&&<div className="empty-result">No matching files</div>}</div>
      <div className="dialog-actions"><button onClick={()=>setSearch(false)}>Close</button></div>
    </div></div>}

    {palette && <div className="overlay" onMouseDown={()=>setPalette(false)}><div className="dialog command-dialog" onMouseDown={e=>e.stopPropagation()}>
      <div className="dialog-title-row"><Activity size={14}/> Command Palette</div>
      <input autoFocus placeholder="Type a command…" value={filter} onChange={e=>setFilter(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){const match=paletteItems.find(i=>(i.label+' '+(i.detail||'')).toLowerCase().includes(filter.toLowerCase()));if(match){setFilter('');action(match.id);}}}}/>
      <div className="results">{paletteItems.filter(i=>(i.label+' '+(i.detail||'')).toLowerCase().includes(filter.toLowerCase())).slice(0,16).map(i=><button key={i.id} onClick={()=>{setFilter('');action(i.id);}}><span>{i.label}</span><kbd>{i.detail}</kbd></button>)}</div>
      <div className="dialog-actions"><button onClick={()=>setPalette(false)}>Close</button></div>
    </div></div>}

    {goToLineOpen && <div className="overlay" onMouseDown={()=>setGoToLineOpen(false)}><div className="dialog" style={{width:'min(340px,90vw)'}} onMouseDown={e=>e.stopPropagation()}>
      <h3>Go to line</h3><input autoFocus type="number" min={1} placeholder="Line number" value={goToLineText} onChange={e=>setGoToLineText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){const n=Number(goToLineText);if(n>0){currentEditor.current?.focusAtLine(n,1);setGoToLineOpen(false);}}}}/>
      <div className="dialog-actions"><button onClick={()=>setGoToLineOpen(false)}>Close</button></div>
    </div></div>}

    {folderPrompt && <div className="overlay" onMouseDown={()=>setFolderPrompt(false)}><div className="dialog" onMouseDown={e=>e.stopPropagation()}>
      <h3>Open folder</h3><div className="dialog-sub">Enter an absolute path to a local folder.</div>
      <input autoFocus placeholder="C:\\path\\to\\project" value={folderPath} onChange={e=>setFolderPath(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void switchWorkspace(folderPath);}}/>
      <div className="dialog-actions"><button onClick={()=>setFolderPrompt(false)}>Cancel</button><button className="primary-action small-primary" onClick={()=>void switchWorkspace(folderPath)}>Open</button></div>
    </div></div>}

    {inline && <div className="overlay" onMouseDown={()=>setInline(false)}><div className="dialog inline-prompt" onMouseDown={e=>e.stopPropagation()}>
      <div className="dialog-title-row"><Sparkles size={14}/> Inline AI edit · {nameOf(current)}</div>
      <textarea autoFocus placeholder="Describe the edit to apply to this file…" value={inlineText} onChange={e=>setInlineText(e.target.value)}/>
      <div className="dialog-actions"><button onClick={()=>setInline(false)}>Cancel</button><button className="primary-action small-primary" disabled={!inlineText.trim()} onClick={()=>{const v=inlineText;setInline(false);setInlineText('');void send(v,true);}}>Apply edit</button></div>
    </div></div>}

    {contextPicker && <QuickPicker title="Add context" multiple items={allFiles.map(e=>({id:e.path,label:nameOf(e.path),detail:e.path})).concat([{id:'@codebase',label:'Codebase search',detail:'Include relevant files from the whole workspace'}])} selected={[...contextPaths,...(useCodebase?['@codebase']:[])]} onPick={toggleContext} onClose={()=>setContextPicker(false)}/>}

    {pending && <ReviewChanges changes={pending} onClose={()=>setPending(null)} onApply={applyReview}/>}
    {settings && <SettingsDialog fontSize={fontSize} onFontSize={n=>{setFontSize(n);try{localStorage.setItem('akis-font-size',String(n));}catch{}}} onReady={v=>{setAiReady(v);request('settings').then((d:any)=>{if(d.model)setAgentModel(d.model);}).catch(()=>{});}} onClose={()=>{setSettings(false);request('settings').then((d:any)=>{setAiReady(!!d.ready);if(d.model)setAgentModel(d.model);}).catch(()=>{});}}/>}
  </main>;
}
