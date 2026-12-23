'use client';
import {useEffect,useState} from 'react';
import {Settings2, X, Sparkles, Check, Eye, EyeOff} from 'lucide-react';
const api='http://127.0.0.1:3001';
export default function SettingsDialog({onClose,onReady,fontSize,onFontSize}:{onClose:()=>void;onReady:(v:boolean)=>void;fontSize:number;onFontSize:(n:number)=>void}){
 const [key,setKey]=useState(''),[model,setModel]=useState(''),[visible,setVisible]=useState(false),[ready,setReady]=useState(false),[notice,setNotice]=useState(''),[tab,setTab]=useState('AI assistant'),[saving,setSaving]=useState(false);
 useEffect(()=>{fetch(api+'/settings').then(r=>r.json()).then(d=>{setModel(d.model);setReady(d.ready);}).catch(()=>setNotice('Local service is unavailable.'));},[]);
 async function save(){setSaving(true);try{const r=await fetch(api+'/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:key.trim(),model:model.trim()})});const d=await r.json();if(!r.ok)throw new Error(d.message||'Could not save settings');setReady(d.ready);onReady(d.ready);setKey('');setNotice('Settings saved for this session.');}catch(e){setNotice(String(e instanceof Error?e.message:e));}finally{setSaving(false);}}
 return <div className="overlay settings-overlay" onMouseDown={onClose}><div className="settings-dialog" role="dialog" aria-modal="true" aria-label="Settings" onMouseDown={e=>e.stopPropagation()}>
  <div className="settings-title"><div><Settings2 size={18}/><strong>Settings</strong></div><button className="small-btn" onClick={onClose} title="Close settings"><X size={18}/></button></div>
  <div className="settings-tabs">{['AI assistant','Editor'].map(t=><button className={tab===t?'current':''} key={t} onClick={()=>{setTab(t);setNotice('');}}>{t}</button>)}</div>
  {tab==='AI assistant'?<div className="settings-content"><div className="settings-intro"><Sparkles size={19}/><h2>AI assistant</h2></div><p>Connect an OpenAI API key to ask questions about your active file. Keys entered here stay in the local service for this session.</p>
   <label>API key <span>{ready?'Connected':'Not connected'}</span></label><div className="secret-field"><input type={visible?'text':'password'} autoComplete="off" placeholder={ready?'Enter a new key to replace it':'Enter API key'} value={key} onChange={e=>setKey(e.target.value)}/><button onClick={()=>setVisible(!visible)} title="Show or hide key">{visible?<EyeOff size={16}/>:<Eye size={16}/>}</button></div>
   <label>Model</label><input value={model} onChange={e=>setModel(e.target.value)} placeholder="gpt-4.1"/>
   <button className="primary-action settings-save" onClick={()=>void save()} disabled={saving||!model.trim()}><Check size={16}/> Save settings</button>
  </div>:<div className="settings-content"><h2>Editor</h2><p>Adjust the code editor text size on this device.</p><label>Font size <span>{fontSize} px</span></label><input type="range" min="11" max="22" value={fontSize} onChange={e=>onFontSize(Number(e.target.value))}/></div>}
  {notice&&<div className="settings-notice" role="status">{notice}</div>}
 </div></div>
}
