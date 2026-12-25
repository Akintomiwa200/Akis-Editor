import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';

const run = promisify(execFile);
export type GitStatusFile = { path: string; status: string; staged: boolean };
export type GitStatus = {
  repo: boolean;
  branch: string;
  upstream: string;
  ahead: number;
  behind: number;
  staged: GitStatusFile[];
  unstaged: GitStatusFile[];
  untracked: GitStatusFile[];
};

async function git(root: string, args: string[]): Promise<string> {
  const { stdout } = await run('git', args, {
    cwd: root,
    windowsHide: true,
    timeout: 20000,
    maxBuffer: 4 * 1024 * 1024,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' },
  });
  return stdout;
}

function safeRelative(root: string, file: string) {
  if (typeof file !== 'string' || !file.trim() || path.isAbsolute(file)) throw new Error('Invalid repository path');
  const rel = file.replaceAll('\\', '/').replace(/^\/+/, '');
  const full = path.resolve(root, rel);
  if (full !== root && !full.startsWith(root + path.sep)) throw new Error('Invalid repository path');
  return rel;
}

export async function gitStatus(root: string): Promise<GitStatus> {
  const empty: GitStatus = { repo: false, branch: '', upstream: '', ahead: 0, behind: 0, staged: [], unstaged: [], untracked: [] };
  try {
    const branchLine = (await git(root, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
    if (!branchLine) return empty;
  } catch {
    return empty;
  }
  const status: GitStatus = { ...empty, repo: true, branch: '' };
  try {
    const out = await git(root, ['status', '--porcelain=v1', '-uall', '--branch']);
    const lines = out.split(/\r?\n/);
    for (const line of lines) {
      if (line.startsWith('## ')) {
        const head = line.slice(3);
        const branchMatch = head.match(/^(.+?)(?:\.\.\.(.+?))?(?: \[(.*)\])?$/);
        if (branchMatch) {
          status.branch = branchMatch[1];
          status.upstream = branchMatch[2] || '';
          const tracking = branchMatch[3] || '';
          status.ahead = Number(tracking.match(/ahead (\d+)/)?.[1] || 0);
          status.behind = Number(tracking.match(/behind (\d+)/)?.[1] || 0);
        }
        continue;
      }
      if (line.length < 4) continue;
      const index = line[0], worktree = line[1], file = line.slice(3).replace(/^"|"$/g, '');
      if (index === '?' && worktree === '?') {
        status.untracked.push({ path: file, status: '??', staged: false });
        continue;
      }
      if (index !== ' ' && index !== '?') status.staged.push({ path: file, status: index, staged: true });
      if (worktree !== ' ' && worktree !== '?') status.unstaged.push({ path: file, status: worktree, staged: false });
    }
  } catch { /* keep empty lists */ }
  return status;
}

export async function gitDiff(root: string, file: string, staged = false) {
  const rel = safeRelative(root, file);
  let original = '';
  let modified = '';
  try {
    original = await git(root, ['show', 'HEAD:' + rel]);
  } catch {
    original = '';
  }
  try {
    modified = staged
      ? await git(root, ['show', ':' + rel])
      : await fs.readFile(path.join(root, rel), 'utf8');
  } catch {
    modified = '';
  }
  let diff = '';
  try {
    diff = await git(root, ['diff', '--no-color', '--max-lines=2000', ...(staged ? ['--cached'] : []), '--', rel]);
  } catch {
    diff = '';
  }
  return { path: rel, staged, original: original.slice(0, 500000), modified: modified.slice(0, 500000), diff: diff.slice(0, 200000) };
}

export async function gitStage(root: string, files: string[]) {
  if (!Array.isArray(files) || !files.length || files.length > 500) throw new Error('Select at least one file');
  await git(root, ['add', '--', ...files.map(f => safeRelative(root, f))]);
  return gitStatus(root);
}

export async function gitUnstage(root: string, files: string[]) {
  if (!Array.isArray(files) || !files.length || files.length > 500) throw new Error('Select at least one file');
  await git(root, ['reset', '-q', 'HEAD', '--', ...files.map(f => safeRelative(root, f))]);
  return gitStatus(root);
}

export async function gitDiscard(root: string, files: string[]) {
  if (!Array.isArray(files) || !files.length || files.length > 500) throw new Error('Select at least one file');
  await git(root, ['restore', '--worktree', '--', ...files.map(f => safeRelative(root, f))]);
  return gitStatus(root);
}

export async function gitCommit(root: string, message: string) {
  if (typeof message !== 'string' || !message.trim() || message.length > 2000) throw new Error('Enter a commit message');
  await git(root, ['commit', '-m', message.trim()]);
  return gitStatus(root);
}

export async function gitLog(root: string, count = 12) {
  try {
    const out = await git(root, ['log', '--oneline', '--decorate', '-n', String(Math.min(Math.max(count, 1), 40))]);
    return out.trim().split(/\r?\n/).filter(Boolean);
  } catch { return []; }
}

export async function gitInit(root: string) {
  await git(root, ['init']);
  return gitStatus(root);
}

export async function gitBranches(root: string) {
  try {
    const out = await git(root, ['branch', '--list', '--format=%(refname:short)']);
    return out.trim().split(/\r?\n/).filter(Boolean);
  } catch { return []; }
}
