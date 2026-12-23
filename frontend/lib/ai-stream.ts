export async function* streamReply(messages:{role:string;content:string}[],context:string,signal:AbortSignal){
 const r=await fetch('http://127.0.0.1:3001/chat/stream',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages,context}),signal});
 if(!r.ok){const d=await r.json().catch(()=>({}));throw Error(d.message||'Chat request failed');}
 if(!r.body)throw Error('Streaming is unavailable');
 const reader=r.body.getReader(),decoder=new TextDecoder();let buffer='';
 try{
  while(true){
   const {done,value}=await reader.read();buffer+=decoder.decode(value,{stream:!done});
   const lines=buffer.split('\n');buffer=lines.pop()||'';
   for(const line of lines){
    if(!line.startsWith('data:'))continue;
    const data=line.slice(5).trim();if(data==='[DONE]')return;
    if(!data)continue;
    let event:any;try{event=JSON.parse(data);}catch{continue;}
    if(event.error)throw Error(event.error.message||'AI stream failed');
    const text=event.choices?.[0]?.delta?.content;if(typeof text==='string')yield text;
   }
   if(done)break;
  }
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
