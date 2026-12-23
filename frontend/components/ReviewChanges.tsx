'use client';
import {useState} from 'react';
import {DiffEditor,loader} from '@monaco-editor/react';
import {Check, X, Files} from 'lucide-react';
loader.config({paths:{vs:'/monaco/vs'}});
export type ProposedChange={path:string;original:string;modified:string;isNew?:boolean};
export default function ReviewChanges({changes,onClose,onApply}:{changes:ProposedChange[];onClose:()=>void;onApply:(changes:ProposedChange[])=>void}){
 const [selected,setSelected]=useState(changes.map(c=>c.path)),[active,setActive]=useState(changes[0]?.path);
 const current=changes.find(c=>c.path===active)||changes[0];
 function toggle(p:string){setSelected(s=>s.includes(p)?s.filter(x=>x!==p):[...s,p]);}
 return <div className="review-overlay"><div className="review-dialog" role="dialog" aria-modal="true" aria-label="Review proposed changes">
  <div className="review-header"><div><Files size={18}/><strong>Review changes</strong><span>{changes.length} file{changes.length===1?'':'s'}</span></div><button title="Close review" onClick={onClose}><X size={18}/></button></div>
  <div className="review-body"><aside className="review-files">{changes.map(c=><div key={c.path} className={active===c.path?'active':''}><input type="checkbox" aria-label={'Include '+c.path} checked={selected.includes(c.path)} onChange={()=>toggle(c.path)}/><button onClick={()=>setActive(c.path)} title={c.path}>{c.path}</button></div>)}</aside>
   <div className="review-diff">{current&&<DiffEditor height="100%" original={current.original} modified={current.modified} language={current.path.endsWith('.tsx')||current.path.endsWith('.ts')?'typescript':current.path.endsWith('.js')?'javascript':'plaintext'} theme="akis-dark" options={{readOnly:true,automaticLayout:true,renderSideBySide:true,scrollBeyondLastLine:false,minimap:{enabled:false}}}/>}</div>
  </div>
  <div className="review-footer"><span>Applied changes remain unsaved until you save each file.</span><button onClick={onClose}>Discard</button><button className="primary-action" disabled={!selected.length} onClick={()=>onApply(changes.filter(c=>selected.includes(c.path)))}><Check size={15}/> Apply selected</button></div>
 </div></div>
}
