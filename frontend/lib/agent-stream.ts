export type AgentEvent = {
  type: 'status' | 'message' | 'tool' | 'approval' | 'command-output' | 'file-changed' | 'plan' | 'done' | 'error';
  text?: string;
  step?: number;
  maxSteps?: number;
  phase?: 'planning' | 'reading' | 'editing' | 'verifying' | 'done' | 'working';
  id?: string;
  name?: string;
  title?: string;
  detail?: string;
  status?: 'running' | 'done' | 'error';
  input?: Record<string, unknown>;
  output?: string;
  path?: string;
  original?: string;
  created?: boolean;
  diff?: string;
  added?: number;
  removed?: number;
  command?: string;
  kind?: 'edit' | 'command';
  steps?: string[];
  model?: string;
  durationMs?: number;
  startedAt?: number;
  message?: string;
  truncated?: boolean;
};

export async function* streamAgent(
  payload: {
    messages: { role: string; content: string }[];
    context: string;
    autoApply: boolean;
    autoRun: boolean;
  },
  signal: AbortSignal,
): AsyncGenerator<AgentEvent> {
  const r = await fetch('http://127.0.0.1:3001/agent/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    throw Error(d.message || 'Agent request failed');
  }
  if (!r.body) throw Error('Streaming is unavailable');
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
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
        try {
          yield JSON.parse(data) as AgentEvent;
        } catch {
          // Ignore malformed SSE frames.
        }
      }
      if (done) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function respondAgentApproval(id: string, approved: boolean, scope: 'once' | 'kind' | 'all' = 'once') {
  const r = await fetch('http://127.0.0.1:3001/agent/approval', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, approved, scope }),
  });
  return r.ok;
}
