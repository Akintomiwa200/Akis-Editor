const { ipcMain } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');

let pty;
try {
  pty = require('@homebridge/node-pty-prebuilt-multiarch');
} catch {
  pty = null;
}

const sessions = new Map();
let sequence = 0;

function candidatesForGitBash() {
  const roots = [
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    'C:\\Program Files',
    'C:\\Program Files (x86)',
  ].filter(Boolean);
  const paths = [];
  for (const root of roots) {
    paths.push(path.join(root, 'Git', 'bin', 'bash.exe'));
    paths.push(path.join(root, 'Git', 'usr', 'bin', 'bash.exe'));
  }
  return [...new Set(paths)];
}

function shellConfigs() {
  if (process.platform === 'win32') {
    const gitBash = candidatesForGitBash().find((p) => { try { return require('node:fs').existsSync(p); } catch { return false; } });
    return [
      gitBash && { id: 'git-bash', label: 'Git Bash', file: gitBash, args: ['--login', '-i'] },
      { id: 'powershell', label: 'PowerShell', file: 'powershell.exe', args: ['-NoLogo'] },
      { id: 'cmd', label: 'Command Prompt', file: 'cmd.exe', args: ['/K'] },
    ].filter(Boolean);
  }
  return [
    { id: 'bash', label: 'Bash', file: 'bash', args: ['-l', '-i'] },
    { id: 'zsh', label: 'Zsh', file: 'zsh', args: ['-l', '-i'] },
    { id: 'sh', label: 'Shell', file: 'sh', args: ['-i'] },
  ];
}

function registerTerminal(win, getOrigin) {
  const trusted = (event) => {
    try {
      return event.sender === win.webContents && new URL(event.senderFrame.url).origin === getOrigin();
    } catch {
      return false;
    }
  };
  const emit = (channel, data) => {
    if (!win.isDestroyed()) win.webContents.send(channel, data);
  };
  const getSession = (id) => sessions.get(id) || null;

  async function closeSession(id) {
    const session = sessions.get(id);
    if (!session) return false;
    sessions.delete(id);
    try { session.pty.kill(); } catch {}
    return true;
  }

  function closeAll() {
    for (const id of [...sessions.keys()]) void closeSession(id);
  }

  ipcMain.handle('terminal-shells', (event) => {
    if (!trusted(event)) return [];
    return shellConfigs().map(({ id, label }) => ({ id, label }));
  });

  ipcMain.handle('terminal-create', async (event, options = {}) => {
    if (!trusted(event)) return { ok: false, error: 'Untrusted window' };
    if (!pty) return { ok: false, error: 'Pseudo-terminal support is unavailable' };
    const cwd = typeof options.cwd === 'string' ? options.cwd : '';
    if (!path.isAbsolute(cwd)) return { ok: false, error: 'Invalid workspace directory' };
    try {
      if (!(await fs.stat(cwd)).isDirectory()) throw Error('Workspace directory not found');
    } catch (e) {
      return { ok: false, error: String(e.message || e) };
    }
    const configs = shellConfigs();
    const config = configs.find((c) => c.id === options.shell) || configs[0];
    if (!config) return { ok: false, error: 'No shell is available' };
    const cols = Math.max(20, Math.min(400, Number(options.cols) || 80));
    const rows = Math.max(5, Math.min(200, Number(options.rows) || 24));
    const id = 'term-' + (++sequence);
    const env = { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor' };
    delete env.ELECTRON_RUN_AS_NODE;
    try {
      const proc = pty.spawn(config.file, config.args, { name: 'xterm-256color', cols, rows, cwd, env });
      sessions.set(id, { id, pty: proc, shell: config.id, label: config.label, cwd });
      proc.onData((text) => emit('terminal-data', { id, text }));
      proc.onExit(({ exitCode, signal }) => {
        sessions.delete(id);
        emit('terminal-exit', { id, exitCode: exitCode ?? (signal ? 1 : 0) });
      });
      return { ok: true, id, shell: config.id, label: config.label, cwd, availableShells: configs.map((c) => ({ id: c.id, label: c.label })) };
    } catch (e) {
      return { ok: false, error: String(e.message || e) };
    }
  });

  ipcMain.handle('terminal-input', (event, id, data) => {
    if (!trusted(event)) return { ok: false };
    const session = sessions.get(id);
    if (!session || typeof data !== 'string' || data.length > 100000) return { ok: false };
    try { session.pty.write(data); return { ok: true }; } catch { return { ok: false }; }
  });

  ipcMain.handle('terminal-resize', (event, id, cols, rows) => {
    if (!trusted(event)) return { ok: false };
    const session = sessions.get(id);
    if (!session) return { ok: false };
    const c = Math.max(20, Math.min(400, Number(cols) || 80));
    const r = Math.max(5, Math.min(200, Number(rows) || 24));
    try { session.pty.resize(c, r); return { ok: true }; } catch { return { ok: false }; }
  });

  ipcMain.handle('terminal-close', async (event, id) => {
    if (!trusted(event)) return { ok: false };
    return { ok: typeof id === 'string' ? await closeSession(id) : false };
  });

  ipcMain.handle('terminal-close-all', (event) => {
    if (!trusted(event)) return { ok: false };
    closeAll();
    return { ok: true };
  });

  win.on('closed', closeAll);
}

module.exports = { registerTerminal };
