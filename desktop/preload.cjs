const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('desktop',{
 chooseWorkspace:()=>ipcRenderer.invoke('choose-workspace'),
 terminalShells:()=>ipcRenderer.invoke('terminal-shells'),
 createTerminal:options=>ipcRenderer.invoke('terminal-create',options),
 sendTerminalInput:(id,data)=>ipcRenderer.invoke('terminal-input',id,data),
 resizeTerminal:(id,cols,rows)=>ipcRenderer.invoke('terminal-resize',id,cols,rows),
 closeTerminal:id=>ipcRenderer.invoke('terminal-close',id),
 closeAllTerminals:()=>ipcRenderer.invoke('terminal-close-all'),
 onTerminalData:listener=>{const fn=(_event,data)=>listener(data);ipcRenderer.on('terminal-data',fn);return ()=>ipcRenderer.removeListener('terminal-data',fn);},
 onTerminalExit:listener=>{const fn=(_event,data)=>listener(data);ipcRenderer.on('terminal-exit',fn);return ()=>ipcRenderer.removeListener('terminal-exit',fn);}
});
