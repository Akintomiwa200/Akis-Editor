'use client';
import {useEffect,useRef,useState} from 'react';
import {Braces, ChevronRight, Code2, Columns2, Copy, FileCode2, Folder, House, Save, Sparkles, X} from 'lucide-react';
import CodeEditor,{type EditorHandle,type Problem} from './CodeEditor';
import {parseSymbols,symbolAtLine} from '../lib/symbols';

function FileIcon({name}:{name:string}){
  const ext=name.split('.').at(-1)?.toLowerCase();
  if(ext==='ts'||ext==='tsx') return <span className="ts-icon">TS</span>;
  if(ext==='js'||ext==='jsx') return <span className="ts-icon js">JS</span>;
  if(ext==='json') return <Braces size={15} className="muted"/>;
  return <FileCode2 size={15} className="muted"/>;
}
function nameOf(p:string){return p.split('/').at(-1)||p;}

type Completion={path:string;offset:number;text:string};

export default function EditorGroup({
  groupIndex,tabs,active,dirty,contents,workspace,fontSize,focused,suggestion,canSplit,welcome,
  editorRef,onFocus,onSelect,onClose,onCloseMany,onSave,onChange,onCursor,onProblems,
  onRequestCompletion,onAcceptCompletion,onDismissCompletion,onSplit,onReveal,onWelcome,onCopyPath,completing,onCloseGroup,
}:{
  groupIndex:0|1;
  tabs:string[];
  active:string;
  dirty:string[];
  contents:Record<string,string>;
  workspace:string;
  fontSize:number;
  focused:boolean;
  suggestion:Completion|null;
  canSplit:boolean;
  welcome:boolean;
  editorRef:React.RefObject<EditorHandle|null>;
  onFocus:()=>void;
  onSelect:(path:string)=>void;
  onClose:(path:string)=>void;
  onCloseMany:(paths:string[])=>void;
  onSave:()=>void;
  onChange:(value:string)=>void;
  onCursor:(line:number,column:number)=>void;
  onProblems:(p:Problem[])=>void;
  onRequestCompletion:()=>void;
  onAcceptCompletion:()=>boolean;
  onDismissCompletion:()=>void;
  onSplit:()=>void;
  onReveal:(path:string)=>void;
  onWelcome:()=>void;
  onCopyPath:(path:string)=>void;
  completing:boolean;
  onCloseGroup?:()=>void;
}){
  const [menu,setMenu]=useState<{path:string;x:number;y:number}|null>(null);
  const [cursor,setCursor]=useState([1,1]);
  const menuRef=useRef<HTMLDivElement>(null);
  const content=contents[active]||'';
  const symbols=parseSymbols(content,active);
  const currentSymbol=symbolAtLine(symbols,cursor[0]);

  useEffect(()=>{const down=(e:MouseEvent)=>{if(!menuRef.current?.contains(e.target as Node))setMenu(null);};window.addEventListener('mousedown',down);return()=>window.removeEventListener('mousedown',down);},[]);
  useEffect(()=>{setCursor([1,1]);},[active]);

  return <div className={'editor-group '+(focused?'group-focused':'')} onMouseDown={onFocus}>
    <div className="tabs">
      {groupIndex===0 && <button className={'home-tab '+(welcome?'home-active':'')} onClick={onWelcome}><House size={15}/> Welcome</button>}
      {!welcome && tabs.map(p=><div className={'tab '+(active===p&&focused?'tab-active':'')+(active===p&&!focused?' tab-secondary':'')} key={p}
        onMouseDown={onFocus}
        onContextMenu={e=>{e.preventDefault();setMenu({path:p,x:e.clientX,y:e.clientY});}}>
        <button onClick={()=>onSelect(p)} title={p}><FileIcon name={p}/><span className="tab-name">{nameOf(p)}</span></button>
        <button className="tab-close" title="Close tab" onClick={()=>onClose(p)}>{dirty.includes(p)?<i className="dot unsaved"/>:<X size={13}/>}</button>
      </div>)}
      <div className="tab-fill"/>
      {onCloseGroup && <button className="small-btn save-tab" title="Close editor group" onClick={onCloseGroup}><X size={14}/></button>}
      {!welcome && active && <button className="small-btn save-tab" title="Save file (Ctrl+S)" onClick={onSave}><Save size={15}/></button>}
      {!welcome && active && focused && <button className="small-btn save-tab" title="Split editor right" onClick={onSplit}><Columns2 size={15}/></button>}
      {!welcome && active && focused && <button className="small-btn save-tab" title="AI completion (Ctrl+Alt+Space)" disabled={completing} onClick={onRequestCompletion}><Sparkles size={15}/></button>}
    </div>
    <div className="breadcrumb">
      {active ? <>{active.split('/').map((part,i,arr)=><span key={i}>{i>0&&<ChevronRight size={13}/>}{i===arr.length-1?<FileCode2 size={14}/>:<Folder size={14}/>}{part}</span>)}
        {currentSymbol && <span className="crumb-symbol"><ChevronRight size={13}/><Braces size={13}/>{currentSymbol.name}</span>}</>
        : <span>No file selected</span>}
    </div>
    {active ? <div className="editor-area monaco-area">
      <CodeEditor ref={editorRef} path={active} workspace={workspace} value={content} fontSize={fontSize}
        onChange={onChange}
        onCursor={(line,column)=>{setCursor([line,column]);onCursor(line,column);}}
        onProblems={onProblems}
        onRequestCompletion={onRequestCompletion}
        onAcceptCompletion={onAcceptCompletion}/>
      {suggestion && suggestion.path===active && <div className="completion-card"><div><Sparkles size={13}/> AI completion ready</div><pre>{suggestion.text.slice(0,500)}</pre><div className="completion-actions"><button onClick={onAcceptCompletion}>Accept (Tab)</button><button onClick={onDismissCompletion}>Dismiss</button></div></div>}
    </div> : <div className="empty-editor"><Code2 size={34}/><p>Open a file from the Explorer</p><button className="secondary-action" onClick={()=>onSelect(tabs[0]||'')}>Go to file (Ctrl+P)</button></div>}

    {menu && <div className="tab-menu" ref={menuRef} style={{left:Math.min(menu.x,window.innerWidth-220),top:menu.y}}>
      <button onClick={()=>{onClose(menu.path);setMenu(null);}}>Close</button>
      <button onClick={()=>{onCloseMany(tabs.filter(p=>p!==menu.path));setMenu(null);}}>Close Others</button>
      <button onClick={()=>{onCloseMany(tabs.slice(tabs.indexOf(menu.path)+1));setMenu(null);}}>Close to the Right</button>
      <button onClick={()=>{onCloseMany(tabs);setMenu(null);}}>Close All</button>
      <hr/>
      <button onClick={()=>{onSplit();setMenu(null);}}>Split Right</button>
      <button onClick={()=>{onReveal(menu.path);setMenu(null);}}>Reveal in Explorer</button>
      <button onClick={()=>{onCopyPath(menu.path);setMenu(null);}}>Copy Relative Path</button>
    </div>}
  </div>;
}
