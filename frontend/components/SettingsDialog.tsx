'use client';
import {useEffect,useState} from 'react';
import {Settings2, X, Sparkles, Check, Eye, EyeOff, Type} from 'lucide-react';
const api='http://127.0.0.1:3001';

export default function SettingsDialog({onClose,onReady,fontSize,onFontSize}:{onClose:()=>void;onReady:(v:boolean)=>void;fontSize:number;onFontSize:(n:number)=>void}){
  const [key,setKey]=useState('');
  const [model,setModel]=useState('gpt-4.1');
  const [visible,setVisible]=useState(false);
  const [ready,setReady]=useState(false);
  const [notice,setNotice]=useState('');
  const [tab,setTab]=useState<'AI assistant'|'Editor'>('AI assistant');
  const [saving,setSaving]=useState(false);

  useEffect(()=>{fetch(api+'/settings').then(r=>r.json()).then((d:any)=>{setModel(d.model||'gpt-4.1');setReady(!!d.ready); onReady(!!d.ready);}).catch(()=>setNotice('Local service is unavailable.'));},[onReady]);

  async function save(){
    setSaving(true); setNotice('');
    try{
      const r=await fetch(api+'/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:key.trim()||undefined,model:model.trim()})});
      const d:any=await r.json().catch(()=>({}));
      if(!r.ok) throw new Error(d.message||'Could not save settings');
      setReady(!!d.ready); onReady(!!d.ready); setKey(''); setNotice(d.ready?'Settings saved. AI features are enabled for this session.':'Settings saved. Add an API key to enable AI features.');
    }catch(e:any){setNotice(e.message||String(e));}
    finally{setSaving(false);}
  }

  return <div className="overlay settings-overlay" onMouseDown={onClose}><div className="settings-dialog" role="dialog" aria-modal="true" aria-label="Settings" onMouseDown={e=>e.stopPropagation()}>
    <div className="settings-title"><div><Settings2 size={18}/><strong>Settings</strong></div><button className="small-btn" onClick={onClose} title="Close settings"><X size={18}/></button></div>
    <div className="settings-tabs">{(['AI assistant','Editor'] as const).map(t=><button className={tab===t?'current':''} key={t} onClick={()=>{setTab(t); setNotice('');}}>{t}</button>)}</div>

    {tab==='AI assistant' ? <div className="settings-content">
      <div className="settings-intro"><Sparkles size={18}/><h2>AI assistant</h2></div>
      <p>Connect an OpenAI-compatible model for Ask, Edit, and inline completions. The key is stored only in the local backend process for this session.</p>
      <label>API key <span className={ready?'ok-label':'muted-label'}>{ready?'Connected':'Not connected'}</span></label>
      <div className="secret-field">
        <input type={visible?'text':'password'} autoComplete="off" spellCheck={false} placeholder={ready?'Enter a new key to replace the current key':'sk-...'} value={key} onChange={e=>setKey(e.target.value)}/>
        <button onClick={()=>setVisible(v=>!v)} title={visible?'Hide key':'Show key'} type="button">{visible?<EyeOff size={16}/>:<Eye size={16}/>}</button>
      </div>
      <label>Model</label>
      <input value={model} onChange={e=>setModel(e.target.value)} placeholder="gpt-4.1"/>
      <div className="settings-help">Used by chat, edit proposals, and Ctrl+Alt+Space completions.</div>
      <button className="primary-action settings-save" onClick={()=>void save()} disabled={saving||!model.trim()}><Check size={16}/> {saving?'Saving...':'Save settings'}</button>
    </div> : <div className="settings-content">
      <div className="settings-intro"><Type size={18}/><h2>Editor</h2></div>
      <p>Customize the editor appearance on this device.</p>
      <label>Font size <span>{fontSize} px</span></label>
      <input type="range" min="11" max="22" value={fontSize} onChange={e=>onFontSize(Number(e.target.value))}/>
      <div className="font-preview" style={{fontSize:fontSize+'px'}}>const greeting = "Hello, Akis Studio";</div>
    </div>}

    {notice && <div className="settings-notice" role="status">{notice}</div>}
  </div></div>;
}
