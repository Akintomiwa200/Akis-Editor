'use client';
import {useEffect,useState} from 'react';
import {Check,Search,X} from 'lucide-react';
export type PickItem={id:string;label:string;detail?:string};
export default function QuickPicker({title,items,onPick,onClose,selected=[],multiple=false}:{title:string;items:PickItem[];onPick:(id:string)=>void;onClose:()=>void;selected?:string[];multiple?:boolean}){
 const [query,setQuery]=useState(''),[index,setIndex]=useState(0);
 const filtered=items.filter(i=>(i.label+' '+(i.detail||'')).toLowerCase().includes(query.toLowerCase())).slice(0,100);
 useEffect(()=>{setIndex(0);},[query]);
 function pick(id:string){onPick(id);if(!multiple)onClose();}
 return <div className="picker-backdrop" onMouseDown={onClose}><div className="quick-picker" role="dialog" aria-modal="true" aria-label={title} onMouseDown={e=>e.stopPropagation()}>
  <div className="picker-title"><strong>{title}</strong><button title="Close" onClick={onClose}><X size={15}/></button></div>
  <div className="picker-input"><Search size={16}/><input autoFocus placeholder="Type to search…" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{
   if(e.key==='Escape'){e.stopPropagation();onClose();}
   if(e.key==='ArrowDown'){e.preventDefault();setIndex(i=>Math.min(i+1,filtered.length-1));}
   if(e.key==='ArrowUp'){e.preventDefault();setIndex(i=>Math.max(0,i-1));}
   if(e.key==='Enter'&&filtered[index]){e.preventDefault();pick(filtered[index].id);}
  }}/></div>
  <div className="picker-results">{filtered.length?filtered.map((i,n)=><button key={i.id} className={n===index?'active':''} onMouseEnter={()=>setIndex(n)} onClick={()=>pick(i.id)}><span><strong>{i.label}</strong>{i.detail&&<small>{i.detail}</small>}</span>{selected.includes(i.id)&&<Check size={15}/>}</button>):<p>No matches</p>}</div>
  {multiple&&<div className="picker-footer"><button onClick={onClose}>Done</button></div>}
 </div></div>
}
