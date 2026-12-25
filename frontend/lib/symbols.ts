export type SymbolItem = {
  name: string;
  kind: 'function' | 'class' | 'interface' | 'type' | 'const' | 'method' | 'import' | 'enum' | 'style' | 'heading' | 'key';
  line: number;
  column: number;
};

const keywords = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'throw', 'new', 'else', 'do', 'try', 'finally', 'await', 'yield', 'typeof', 'case', 'delete', 'void', 'in', 'of', 'with']);

export function parseSymbols(content: string, path: string): SymbolItem[] {
  const lines = content.split(/\r?\n/);
  const out: SymbolItem[] = [];
  const ext = path.split('.').at(-1)?.toLowerCase();
  const code = !['css', 'scss', 'md', 'json'].includes(ext || '');

  for (let i = 0; i < lines.length && out.length < 400; i++) {
    const line = lines[i];
    const lineNumber = i + 1;
    if (code) {
      let m = line.match(/^\s*(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:async\s+)?(function|class|interface|type|enum|const|let|var)\s+([A-Za-z_$][\w$]*)/);
      if (m) {
        const kind = (['const', 'let', 'var'].includes(m[1]) ? 'const' : m[1]) as SymbolItem['kind'];
        out.push({ name: m[2], kind, line: lineNumber, column: (m.index || 0) + m[0].indexOf(m[2]) + 1 });
        continue;
      }
      m = line.match(/^import\s+(?:type\s+)?([\s\S]*?)\s+from\s+['"]/);
      if (m) {
        const names = m[1].replace(/[{}*]/g, ' ').split(/[,\s]+/).filter(x => x && x !== 'as');
        out.push({ name: 'import ' + (names.at(-1) || 'module'), kind: 'import', line: lineNumber, column: 1 });
        continue;
      }
      if (/^\s{2,}/.test(line)) {
        m = line.match(/^\s+(?:(?:public|private|protected|static|readonly|async|get|set|override)\s+)*([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*\(/);
        if (m && !keywords.has(m[1])) {
          out.push({ name: m[1] + '()', kind: 'method', line: lineNumber, column: (m.index || 0) + m[1].length * 0 + 3 });
        }
      }
    } else if (ext === 'css' || ext === 'scss') {
      const m = line.match(/^\s*([.#:@]?[A-Za-z_][\w-]*(?:\s*,\s*[.#][\w-]+)*)\s*\{/);
      if (m) out.push({ name: m[1].trim(), kind: 'style', line: lineNumber, column: (m.index || 0) + 1 });
    } else if (ext === 'md') {
      const m = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
      if (m) out.push({ name: m[2], kind: 'heading', line: lineNumber, column: 1 });
    } else if (ext === 'json') {
      const m = line.match(/^\s*"([^"]+)"\s*:/);
      if (m) out.push({ name: m[1], kind: 'key', line: lineNumber, column: (m.index || 0) + 1 });
    }
  }
  return out;
}

export function symbolAtLine(symbols: SymbolItem[], line: number): SymbolItem | null {
  let found: SymbolItem | null = null;
  for (const s of symbols) {
    if (s.line > line) break;
    if (s.kind !== 'import') found = s;
  }
  return found;
}
