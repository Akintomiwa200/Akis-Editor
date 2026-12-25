import type { ServerResponse } from 'node:http';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { searchContext } from './context.js';
import { gitStatus } from './git.js';

export type AgentMessage = { role: string; content: string };
export type AgentContext = {
  root: () => Promise<string>;
  safe: (name: string, options?: { allowMissing?: boolean }) => Promise<string>;
  assertEditable: (file: string) => void;
  tree: () => Promise<unknown[]>;
};

type PendingApproval = { resolve: (approved: boolean) => void; timer: NodeJS.Timeout; kind: 'edit' | 'command' };
const approvals = new Map<string, PendingApproval>();

export function respondApproval(id: string, approved: boolean, scope?: 'once' | 'kind' | 'all') {
  const pending = approvals.get(id);
  if (!pending) return false;
  if (approved && scope && scope !== 'once') {
    for (const [otherId, other] of [...approvals]) {
      if (otherId === id || (scope === 'kind' && other.kind !== pending.kind)) continue;
      clearTimeout(other.timer);
      approvals.delete(otherId);
      other.resolve(true);
    }
  }
  clearTimeout(pending.timer);
  approvals.delete(id);
  pending.resolve(approved);
  return true;
}

function cancelApprovals() {
  for (const [id, pending] of approvals) {
    clearTimeout(pending.timer);
    approvals.delete(id);
    pending.resolve(false);
  }
}

function emit(res: ServerResponse, event: Record<string, unknown>) {
  if (!res.destroyed && !res.headersSent) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
  }
  if (!res.destroyed && res.headersSent) res.write(`data: ${JSON.stringify(event)}\n\n`);
}

function requestApproval(
  res: ServerResponse,
  id: string,
  kind: 'edit' | 'command',
  title: string,
  detail: string,
  extra: Record<string, unknown>,
  signal: AbortSignal,
): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve(false);
    const finish = (approved: boolean) => {
      clearTimeout(timer);
      approvals.delete(id);
      signal.removeEventListener('abort', onAbort);
      resolve(approved);
    };
    const onAbort = () => finish(false);
    const timer = setTimeout(() => finish(false), 180000);
    signal.addEventListener('abort', onAbort, { once: true });
    approvals.set(id, { resolve: finish, timer, kind });
    emit(res, { type: 'approval', id, kind, title, detail, ...extra });
  });
}

const tools = [
  { type: 'function', function: { name: 'list_files', description: 'List files and folders in the workspace using relative paths.', parameters: { type: 'object', properties: {}, additionalProperties: false } } },
  { type: 'function', function: { name: 'read_file', description: 'Read the full contents of one workspace file. Maximum 100,000 characters.', parameters: { type: 'object', properties: { path: { type: 'string', description: 'Relative path from the workspace root' } }, required: ['path'] } } },
  { type: 'function', function: { name: 'search_files', description: 'Search the workspace for code relevant to a query or keywords. Returns matching files and excerpts.', parameters: { type: 'object', properties: { query: { type: 'string', description: 'Keywords or natural language query' } }, required: ['query'] } } },
  { type: 'function', function: { name: 'git_status', description: 'Inspect the Git branch and working tree status (read only).', parameters: { type: 'object', properties: {}, additionalProperties: false } } },
  { type: 'function', function: { name: 'edit_file', description: 'Create a new file or replace the complete contents of a file. Provide the complete final file content, not a partial patch. Inspect the file first with read_file when editing.', parameters: { type: 'object', properties: { path: { type: 'string', description: 'Relative path from the workspace root' }, content: { type: 'string', description: 'Complete final file contents' }, reason: { type: 'string', description: 'Short explanation of the change' } }, required: ['path', 'content'] } } },
  { type: 'function', function: { name: 'run_command', description: 'Run a non-interactive shell command in the workspace root (for example tests, builds, or inspecting files). Interactive programs are not supported.', parameters: { type: 'object', properties: { command: { type: 'string', description: 'Shell command to execute' }, reason: { type: 'string', description: 'Why this command is needed' } }, required: ['command'] } } },
];

const blockedCommand = /(?:rm\s+-rf|del\s+\/[fsq]|format\s+[a-z]:|diskpart|shutdown\b|taskkill\b|git\s+(?:reset\s+--hard|clean\s+-fd)|Remove-Item\s+-Recurse|Start-Process|iwr\b|Invoke-WebRequest\b)/i;

function normalizeArgs(raw: unknown): Record<string, unknown> {
  if (typeof raw !== 'string') return {};
  try {
    const value = JSON.parse(raw);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

export function previewDiff(original: string, modified: string, limit = 120) {
  const a = original.split('\n');
  const b = modified.split('\n');
  const lines: string[] = [];
  let added = 0, removed = 0;
  for (let i = 0; i < Math.max(a.length, b.length) && lines.length < limit; i++) {
    if (a[i] !== b[i]) {
      if (a[i] !== undefined) { lines.push(`- ${a[i]}`.slice(0, 300)); removed++; }
      if (b[i] !== undefined) { lines.push(`+ ${b[i]}`.slice(0, 300)); added++; }
    } else if (lines.length > 0 && lines.length < limit - 4) {
      lines.push(`  ${a[i]}`.slice(0, 300));
    }
  }
  return { diff: lines.join('\n').slice(0, 12000), added, removed };
}

type StreamedToolCall = { id?: string; name?: string; arguments: string };
type ModelReply = { content: string; tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[] };

async function callModel(
  key: string,
  model: string,
  history: Record<string, unknown>[],
  signal: AbortSignal,
  onText: (delta: string) => void,
): Promise<ModelReply> {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    signal: AbortSignal.any([signal, AbortSignal.timeout(90000)]),
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, tools, tool_choice: 'auto', stream: true, messages: history }),
  });
  if (!response.ok) throw new Error(`AI provider request failed (${response.status})`);
  if (!response.body) throw new Error('AI provider returned no stream');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const calls = new Map<number, StreamedToolCall>();
  let buffer = '';
  let content = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        let chunk: { choices?: { delta?: { content?: string | null; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[] } }[] };
        try { chunk = JSON.parse(data); } catch { continue; }
        const delta = chunk.choices?.[0]?.delta;
        if (delta?.content) { content += delta.content; onText(delta.content); }
        for (const call of delta?.tool_calls || []) {
          const index = call.index ?? 0;
          const current = calls.get(index) || { arguments: '' };
          if (call.id) current.id = call.id;
          if (call.function?.name) current.name = call.function.name;
          if (call.function?.arguments) current.arguments += call.function.arguments;
          calls.set(index, current);
        }
      }
      if (done) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  const tool_calls = [...calls.entries()].sort((a, b) => a[0] - b[0])
    .filter(([, c]) => c.name)
    .map(([, c]) => ({ id: c.id || randomUUID(), type: 'function' as const, function: { name: c.name!, arguments: c.arguments || '{}' } }));
  return { content, ...(tool_calls.length ? { tool_calls } : {}) };
}

async function runCommand(command: string, cwd: string, id: string, res: ServerResponse, signal: AbortSignal): Promise<string> {
  if (blockedCommand.test(command)) return 'Blocked: this command matches the unsafe-command policy.';
  return new Promise((resolve) => {
    let out = '';
    let finished = false;
    const proc = spawn(command, {
      cwd,
      shell: true,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, CI: '1', FORCE_COLOR: '0', NO_COLOR: '1' },
    });
    const append = (text: string) => {
      if (out.length >= 12000) return;
      out = (out + text).slice(0, 12000);
      emit(res, { type: 'command-output', id, text });
    };
    proc.stdout?.on('data', (b: Buffer) => append(b.toString()));
    proc.stderr?.on('data', (b: Buffer) => append(b.toString()));
    const kill = () => {
      if (process.platform === 'win32' && proc.pid) {
        spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => proc.kill());
      } else {
        proc.kill('SIGTERM');
      }
    };
    const onAbort = () => { if (!finished) { append('\n[Interrupted]\n'); kill(); } };
    signal.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(() => { if (!finished) { append('\n[Timed out after 30 seconds]\n'); kill(); } }, 30000);
    proc.on('error', (e) => { if (!finished) { finished = true; clearTimeout(timer); signal.removeEventListener('abort', onAbort); resolve(`Error: ${e.message}`); } });
    proc.on('close', (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      resolve(`${out}\n[Exit code: ${code ?? 'unknown'}]`.trim());
    });
  });
}

function planFor(prompt: string) {
  const lower = prompt.toLowerCase();
  const steps = ['Inspect workspace context'];
  if (/create|add|implement|build|write|fix|refactor|update|change|edit/.test(lower)) steps.push('Plan and apply focused edits');
  if (/test|build|run|verify|check|lint|compile/.test(lower)) steps.push('Verify with workspace commands');
  steps.push('Summarize results');
  return steps;
}

export async function streamAgent(
  res: ServerResponse,
  key: string,
  model: string,
  messages: AgentMessage[],
  context: string,
  options: { autoApply: boolean; autoRun: boolean; ctx: AgentContext },
) {
  if (!key) throw new Error('Connect an API key in Settings to enable Agent mode.');
  if (!Array.isArray(messages) || !messages.some((m) => m && m.role === 'user')) throw new Error('Send a message to start the agent.');

  const abort = new AbortController();
  const onClose = () => { abort.abort(); cancelApprovals(); };
  res.on('close', onClose);
  const signal = abort.signal;
  const { ctx, autoApply, autoRun } = options;
  const base = await ctx.root();
  const lastUser = [...messages].reverse().find(m => m.role === 'user')?.content || '';
  const plan = planFor(lastUser);

  emit(res, { type: 'plan', steps: plan, model });
  const history: Record<string, unknown>[] = [
    {
      role: 'system',
      content: [
        'You are Akis Agent, an autonomous coding agent inside a local desktop IDE (Zed / Cursor / VS Code inspired).',
        'Use the available tools to inspect the project, make real edits, and verify your work with commands.',
        'Always read or search before editing. Keep changes focused on the user request.',
        'Prefer non-interactive commands. Do not run destructive commands.',
        'When you create or edit files, provide the COMPLETE final content of each file.',
        'Report concise progress and a clear final summary. If the user only asks a question, answer without changing files.',
        `Workspace: ${base}`,
        context ? `Active context:\n${context.slice(0, 8000)}` : '',
      ].filter(Boolean).join('\n\n'),
    },
    ...messages.filter((m) => m && ['user', 'assistant'].includes(m.role) && typeof m.content === 'string').slice(-24).map((m) => ({ role: m.role, content: m.content.slice(0, 20000) })),
  ];

  const MAX_STEPS = 10;
  const started = Date.now();
  const emitStatus = (text: string, step: number, phase = 'working') => emit(res, { type: 'status', text, step, maxSteps: MAX_STEPS, phase });

  try {
    emitStatus('Agent started', 0, 'planning');
    for (let step = 0; step < MAX_STEPS; step++) {
      if (signal.aborted) break;
      let reply: ModelReply;
      try {
        reply = await callModel(key, model, history, signal, (delta) => emit(res, { type: 'message', text: delta }));
      } catch (e: unknown) {
        if (!signal.aborted) {
          emit(res, { type: 'error', message: e instanceof Error ? e.message : String(e) });
          return;
        }
        break;
      }
      history.push({ role: 'assistant', content: reply.content || '', ...(reply.tool_calls ? { tool_calls: reply.tool_calls } : {}) });

      const calls = (reply.tool_calls || []).filter((c) => c.type === 'function' && c.function?.name);
      if (!calls.length) {
        emitStatus('Done', step + 1, 'done');
        emit(res, { type: 'done', durationMs: Date.now() - started });
        return;
      }

      const phase = calls.some(c => c.function.name === 'edit_file') ? 'editing'
        : calls.some(c => c.function.name === 'run_command') ? 'verifying'
        : 'reading';
      emitStatus(`Step ${step + 1} of ${MAX_STEPS} · ${calls.length} tool call${calls.length === 1 ? '' : 's'}`, step + 1, phase);
      for (const call of calls) {
        if (signal.aborted) break;
        const id = call.id || randomUUID();
        const name = call.function!.name!;
        const args = normalizeArgs(call.function?.arguments);
        const startedAt = Date.now();
        emit(res, { type: 'tool', id, name, status: 'running', input: args, startedAt });

        let output = '';
        const asString = (v: unknown) => typeof v === 'string' ? v : '';
        try {
          if (name === 'list_files') {
            output = JSON.stringify(await ctx.tree()).slice(0, 12000);
          } else if (name === 'read_file') {
            const file = await ctx.safe(asString(args.path));
            const stat = await fs.stat(file);
            if (stat.isDirectory() || stat.size > 100000) throw new Error('File is not readable or too large');
            output = await fs.readFile(file, 'utf8');
          } else if (name === 'search_files') {
            const query = asString(args.query);
            output = JSON.stringify(await searchContext(base, query));
          } else if (name === 'git_status') {
            output = JSON.stringify(await gitStatus(base));
          } else if (name === 'edit_file') {
            const rel = asString(args.path).replaceAll('\\', '/').replace(/^\/+/, '');
            const content = asString(args.content);
            if (!rel || content.length > 100000) throw new Error('Invalid file path or content too large');
            const existing = await ctx.safe(rel).catch(() => null);
            const stat = existing ? await fs.stat(existing).catch(() => null) : null;
            if (stat?.isDirectory() || (existing && (await fs.stat(existing)).size > 1000000)) throw new Error('Target is not a writable file');
            const target = await ctx.safe(rel, { allowMissing: true });
            ctx.assertEditable(await fs.realpath(path.dirname(target)));
            const original = existing ? await fs.readFile(existing, 'utf8') : '';
            if (original === content) output = 'File already matches the requested content.';
            else {
              const preview = previewDiff(original, content);
              const detail = `${rel}\n\n${preview.diff || '(new empty file)'}`;
              const approved = autoApply || await requestApproval(
                res, id, 'edit', existing ? 'Agent edit' : 'Agent new file', detail,
                { path: rel, diff: preview.diff, added: preview.added, removed: preview.removed, created: !existing },
                signal,
              );
              if (!approved) output = 'User denied the file edit.';
              else {
                await fs.mkdir(path.dirname(target), { recursive: true });
                await fs.writeFile(target, content, 'utf8');
                emit(res, { type: 'file-changed', path: rel, original, created: !existing, diff: preview.diff, added: preview.added, removed: preview.removed });
                output = `Applied changes to ${rel} (+${preview.added} -${preview.removed}).`;
              }
            }
          } else if (name === 'run_command') {
            const command = asString(args.command);
            if (!command || command.length > 2000) throw new Error('Invalid command');
            const approved = autoRun || await requestApproval(
              res, id, 'command', 'Agent command', command, { command }, signal,
            );
            output = approved ? await runCommand(command, base, id, res, signal) : 'User denied the command.';
          } else {
            throw new Error(`Unknown tool: ${name}`);
          }
          emit(res, { type: 'tool', id, name, status: 'done', input: args, output: output.slice(0, 12000), durationMs: Date.now() - startedAt });
        } catch (e: unknown) {
          output = e instanceof Error ? e.message : String(e);
          emit(res, { type: 'tool', id, name, status: 'error', input: args, output, durationMs: Date.now() - startedAt });
        }
        history.push({ role: 'tool', tool_call_id: id, name, content: output.slice(0, 12000) });
      }
    }
    emitStatus('Step limit reached', MAX_STEPS, 'done');
    emit(res, { type: 'done', truncated: true, durationMs: Date.now() - started });
  } catch (e: unknown) {
    if (!signal.aborted) {
      if (!res.headersSent) throw e;
      emit(res, { type: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  } finally {
    res.off('close', onClose);
    cancelApprovals();
    if (res.headersSent && !res.destroyed) res.end();
  }
}
