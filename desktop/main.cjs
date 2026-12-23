const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const path = require('node:path');
const http = require('node:http');
const fs = require('node:fs');
let server;
app.whenReady().then(async () => {
  const dev = !app.isPackaged && process.env.NODE_ENV !== 'production' && !process.argv.includes('--production');
  let url = 'http://127.0.0.1:3000';
  if (!dev) {
    const backend = await import('../backend/dist/main.js');
    await backend.start();
    const root = path.resolve(__dirname, '../frontend/out');
    const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.txt':'text/plain','.svg':'image/svg+xml','.woff2':'font/woff2'};
    server = http.createServer((req,res) => {
      let file;
      try { file = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname)); } catch { res.writeHead(400).end(); return; }
      if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
      if (file === root) file = path.join(root,'index.html');
      fs.readFile(file,(err,data) => { if(err) {res.writeHead(404).end();return;} res.setHeader('Content-Type',types[path.extname(file)] || 'application/octet-stream');res.end(data); });
    });
    await new Promise(resolve => server.listen(3000,'127.0.0.1',resolve));
  }
  ipcMain.handle('choose-workspace',async () => { const r=await dialog.showOpenDialog({properties:['openDirectory']}); return r.canceled ? null : r.filePaths[0]; });
  const win = new BrowserWindow({title:'Akis Studio',width:1440,height:900,minWidth:900,minHeight:600,autoHideMenuBar:true,backgroundColor:'#101114',webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false}});
  win.webContents.on('will-navigate',(event,target)=>{if(new URL(target).origin!==new URL(url).origin)event.preventDefault();});
  require('./terminal.cjs').registerTerminal(win,()=>new URL(url).origin);
  win.webContents.setWindowOpenHandler(() => ({action:'deny'}));
  await win.loadURL(url);
});
app.on('window-all-closed',()=>{ if(server) server.close(); app.quit(); });

