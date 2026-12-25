'use client';
import {useEffect,useRef,useState} from 'react';
import {Layers3,Search,PanelBottom,MessageSquare,Settings2} from 'lucide-react';
export type ActionName='open'|'newFile'|'newFolder'|'save'|'search'|'explorer'|'searchFiles'|'sourceControl'|'runView'|'palette'|'terminal'|'newTerminal'|'chat'|'normalMode'|'agentMode'|'settings'|'undo'|'redo'|'selectAll'|'find'|'format'|'completion'|'inline'|'problems'|'output'|'welcome'|'help'|'splitEditor'|'closeSplit'|'toggleSidebar'|'toggleAssistant'|'togglePanel'|'goToLine'|'toggleOutline';
type Item=[string,ActionName,string?];
const menus:Record<string,Item[]>={
 File:[['Welcome','welcome'],['Open folder…','open'],['New file…','newFile'],['New folder…','newFolder'],['Save','save','Ctrl S']],
 Edit:[['Undo','undo','Ctrl Z'],['Redo','redo','Ctrl Y'],['Select all','selectAll','Ctrl A'],['Find in file','find','Ctrl F'],['Format document','format'],['Search in files','searchFiles','Ctrl Shift F'],['Inline AI edit','inline','Ctrl K']],
 Selection:[['Select all','selectAll','Ctrl A']],
 View:[['Command palette','palette','Ctrl Shift P'],['Explorer','explorer'],['Search in files','searchFiles','Ctrl Shift F'],['Source Control','sourceControl','Ctrl Shift G'],['Run and Debug','runView','Ctrl Shift D'],['Toggle outline','toggleOutline'],['Split editor right','splitEditor','Ctrl \\'],['Toggle sidebar','toggleSidebar','Ctrl B'],['Toggle panel','togglePanel','Ctrl J'],['Toggle assistant','chat','Ctrl L'],['Normal mode','normalMode'],['Agent mode','agentMode','Ctrl Shift A'],['Problems','problems'],['Output','output'],['Settings','settings']],
 Go:[['Go to file','search','Ctrl P'],['Go to line','goToLine','Ctrl G'],['Search in files','searchFiles','Ctrl Shift F'],['Command palette','palette','Ctrl Shift P']],
 Run:[['Run and Debug','runView','Ctrl Shift D'],['Open terminal','terminal'],['New terminal','newTerminal','Ctrl Shift `'],['AI completion','completion','Ctrl Alt Space']],
 Terminal:[['Toggle terminal','terminal','Ctrl `'],['New terminal','newTerminal','Ctrl Shift `'],['Close terminal panel','togglePanel','Ctrl J']],
 Help:[['Keyboard shortcuts','help'],['Settings','settings']]
};
export default function DesktopBar({workspace,connected,onAction}:{workspace:string;connected:boolean;onAction:(a:ActionName)=>void}){
 const [menu,setMenu]=useState<string|null>(null);const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>{const down=(e:MouseEvent)=>{if(!ref.current?.contains(e.target as Node))setMenu(null);};const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setMenu(null);};window.addEventListener('mousedown',down);window.addEventListener('keydown',key);return()=>{window.removeEventListener('mousedown',down);window.removeEventListener('keydown',key);};},[]);
 function run(a:ActionName){setMenu(null);onAction(a);}
 return <header className="desktop-bar" ref={ref}>
  <div className="desktop-brand" title="Akis Studio"><Layers3 size={17}/><strong>Akis</strong></div>
  <div className="desktop-menus">{Object.entries(menus).map(([name,items])=><div className="menu-anchor" key={name}>
   <button className={menu===name?'menu-open':''} onMouseEnter={()=>{if(menu)setMenu(name);}} onClick={()=>setMenu(menu===name?null:name)} aria-expanded={menu===name}>{name}</button>
   {menu===name&&<div className="menu-pop">{items.map(([label,action,key],i)=><button key={label+i} onClick={()=>run(action)}><span>{label}</span><kbd>{key}</kbd></button>)}</div>}
  </div>)}</div>
  <button className="desktop-search" onClick={()=>run('search')}><Search size={14}/><span>{workspace==='workspace'?'Search files':workspace}</span><kbd>Ctrl P</kbd></button>
  <div className="desktop-actions"><span className={'connection '+(connected?'connected':'')} title={connected?'Local service connected':'Local service offline'}><i/></span><button title="Toggle terminal (Ctrl+`)" onClick={()=>run('terminal')}><PanelBottom size={16}/></button><button title="Toggle assistant (Ctrl+L)" onClick={()=>run('chat')}><MessageSquare size={16}/></button><button title="Settings" onClick={()=>run('settings')}><Settings2 size={16}/></button></div>
 </header>;
}
