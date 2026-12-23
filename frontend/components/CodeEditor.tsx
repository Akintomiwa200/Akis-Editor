'use client';
import Editor,{loader,type OnMount,type BeforeMount} from '@monaco-editor/react';
import {forwardRef,useImperativeHandle,useRef} from 'react';
import type {editor as MonacoEditor} from 'monaco-editor';
loader.config({paths:{vs:'/monaco/vs'}});
export type EditorHandle={getOffset:()=>number;getValue:()=>string;focusAt:(offset:number)=>void;focusAtLine:(line:number,column:number)=>void;runAction:(action:string)=>void};
export type Problem={message:string;line:number;column:number;severity:number};
type Props={path:string;workspace:string;value:string;fontSize:number;onChange:(value:string)=>void;onCursor:(line:number,column:number)=>void;onRequestCompletion:()=>void;onAcceptCompletion:()=>boolean;onProblems:(p:Problem[])=>void};
function language(path:string){
 const ext=path.split('.').at(-1)?.toLowerCase();
 return ({ts:'typescript',tsx:'typescript',js:'javascript',jsx:'javascript',json:'json',css:'css',scss:'scss',html:'html',md:'markdown',yaml:'yaml',yml:'yaml',py:'python',sql:'sql',sh:'shell',ps1:'powershell',xml:'xml',java:'java',go:'go',rs:'rust'} as Record<string,string>)[ext||'']||'plaintext';
}
const CodeEditor=forwardRef<EditorHandle,Props>(function CodeEditor(props,ref){
 const instance=useRef<MonacoEditor.IStandaloneCodeEditor|null>(null);
 const latest=useRef(props);latest.current=props;
 useImperativeHandle(ref,()=>({
  runAction:action=>{const e=instance.current;if(!e)return;e.focus();if(action==="undo"||action==="redo")e.trigger("menu",action,null);else if(action==="selectAll"){const m=e.getModel();if(m)e.setSelection(m.getFullModelRange());}else void e.getAction(action==="find"?"actions.find":"editor.action.formatDocument")?.run();},
  getOffset:()=>{const e=instance.current,m=e?.getModel(),p=e?.getPosition();return m&&p?m.getOffsetAt(p):0;},
  getValue:()=>instance.current?.getValue()||'',
  focusAt:offset=>{const e=instance.current,m=e?.getModel();if(e&&m){const p=m.getPositionAt(offset);e.setPosition(p);e.focus();}},
  focusAtLine:(line,column)=>{const e=instance.current;if(e){e.setPosition({lineNumber:line,column});e.revealPositionInCenter({lineNumber:line,column});e.focus();}}
 }),[]);
 const beforeMount:BeforeMount=monaco=>{
  monaco.editor.defineTheme('akis-dark',{base:'vs-dark',inherit:true,rules:[
   {token:'comment',foreground:'777E90'},{token:'keyword',foreground:'BD9AFA'},
   {token:'string',foreground:'A9D6A2'},{token:'number',foreground:'EAB68C'}
  ],colors:{'editor.background':'#17181E','editor.foreground':'#D5D7E2','editorLineNumber.foreground':'#626574','editorLineNumber.activeForeground':'#B6A8FA','editorCursor.foreground':'#D9CCFF','editor.selectionBackground':'#554782','editor.lineHighlightBackground':'#20212A','editorWidget.background':'#25252F','editorSuggestWidget.background':'#25252F','editorSuggestWidget.border':'#484456'}});
  monaco.languages.typescript.typescriptDefaults.setCompilerOptions({target:monaco.languages.typescript.ScriptTarget.ES2022,jsx:monaco.languages.typescript.JsxEmit.ReactJSX,allowNonTsExtensions:true,allowJs:true});
 };
 const onMount:OnMount=(editor,monaco)=>{
  instance.current=editor;
  editor.onDidChangeCursorPosition(e=>latest.current.onCursor(e.position.lineNumber,e.position.column));
  editor.onKeyDown(e=>{
   if((e.ctrlKey||e.metaKey)&&e.altKey&&e.browserEvent.code==='Space'){e.preventDefault();e.stopPropagation();latest.current.onRequestCompletion();return;}
   if(e.keyCode===monaco.KeyCode.Tab&&latest.current.onAcceptCompletion()){e.preventDefault();e.stopPropagation();}
  });
  editor.onDidDispose(()=>{if(instance.current===editor)instance.current=null;});
 };
 return <Editor height="100%" path={'file:///akis/'+encodeURIComponent(props.workspace)+'/'+props.path.split('/').map(encodeURIComponent).join('/')}
  language={language(props.path)} value={props.value} theme="akis-dark" keepCurrentModel
  beforeMount={beforeMount} onMount={onMount} onChange={v=>latest.current.onChange(v||'')}
  onValidate={markers=>latest.current.onProblems(markers.map(m=>({message:m.message,line:m.startLineNumber,column:m.startColumn,severity:m.severity})))}
  loading={<div className="editor-loading">Loading editor…</div>}
  options={{automaticLayout:true,fontSize:props.fontSize,fontFamily:"Consolas, 'Courier New', monospace",lineHeight:Math.round(props.fontSize*1.75),minimap:{enabled:true,scale:1},scrollBeyondLastLine:false,wordWrap:'off',padding:{top:8,bottom:12},stickyScroll:{enabled:true},bracketPairColorization:{enabled:true},renderLineHighlight:'line',overviewRulerLanes:2,quickSuggestions:true,tabSize:2,accessibilitySupport:'auto'}}/>;
});
export default CodeEditor;
