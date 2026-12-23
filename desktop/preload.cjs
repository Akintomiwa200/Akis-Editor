const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('desktop',{
 chooseWorkspace:()=>ipcRenderer.invoke('choose-workspace'),
 startTerminal:(command,cwd)=>ipcRenderer.invoke('terminal-start',command,cwd),
 stopTerminal:()=>ipcRenderer.invoke('terminal-stop'),
 onTerminalData:listener=>{const fn=(_event,data)=>listener(data);ipcRenderer.on('terminal-data',fn);return ()=>ipcRenderer.removeListener('terminal-data',fn);}
});
