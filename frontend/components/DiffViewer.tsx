'use client';
import {DiffEditor,loader,type DiffBeforeMount} from '@monaco-editor/react';
import {FileCode2, GitCompareArrows, X} from 'lucide-react';

loader.config({paths:{vs:'/monaco/vs'}});

function language(path:string){
  const ext=path.split('.').at(-1)?.toLowerCase();
  return ({ts:'typescript',tsx:'typescript',js:'javascript',jsx:'javascript',json:'json',css:'css',scss:'scss',html:'html',md:'markdown',yaml:'yaml',yml:'yaml',py:'python',sql:'sql',sh:'shell',ps1:'powershell'})[ext||'']||'plaintext';
}
const beforeMount:DiffBeforeMount=monaco=>{
  monaco.editor.defineTheme('akis-dark',{base:'vs-dark',inherit:true,rules:[
    {token:'comment',foreground:'777E90'},{token:'keyword',foreground:'BD9AFA'},
    {token:'string',foreground:'A9D6A2'},{token:'number',foreground:'EAB68C'}
  ],colors:{'editor.background':'#17181E','editor.foreground':'#D5D7E2','diffEditor.insertedTextBackground':'#2d613d66','diffEditor.removedTextBackground':'#7a323c66','diffEditor.insertedLineBackground':'#1e3a2799','diffEditor.removedLineBackground':'#3c202699'}});
};

export default function DiffViewer({path,original,modified,staged,added,removed,fontSize,onClose}:{path:string;original:string;modified:string;staged:boolean;added?:number;removed?:number;fontSize:number;onClose:()=>void}){
  return <div className="diff-view">
    <div className="diff-head">
      <GitCompareArrows size={14}/><strong>{path}</strong>
      <span className="diff-label">{staged?'HEAD vs Staged (Index)':'HEAD vs Working tree'}</span>
      {added!==undefined&&<span className="diff-tag">+{added} -{removed||0}</span>}
      <button className="small-btn" title="Close diff" onClick={onClose}><X size={14}/></button>
    </div>
    <div className="diff-editor">
      <DiffEditor height="100%" theme="akis-dark" language={language(path)} original={original} modified={modified}
        beforeMount={beforeMount}
        loading={<div className="editor-loading">Loading diff…</div>}
        options={{automaticLayout:true,fontSize,fontFamily:"Consolas, 'Courier New', monospace",readOnly:true,scrollBeyondLastLine:false,minimap:{enabled:false}}}/>
    </div>
    <div className="diff-foot"><FileCode2 size={12}/> Read-only comparison · edit the file in the editor to make changes</div>
  </div>;
}
