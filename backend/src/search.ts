import * as fs from 'node:fs/promises';
import * as path from 'node:path';

export type SearchMatch = { line: number; column: number; length: number; text: string; ranges: [number, number][] };
export type SearchFileResult = { path: string; matches: SearchMatch[]; truncated?: boolean };
export type SearchOptions = {
  query: string;
  regex?: boolean;
  caseSensitive?: boolean;
  wholeWord?: boolean;
  include?: string;
  exclude?: string;
  files?: string[];
  maxMatches?: number;
};

const ignoredDirs = new Set(['node_modules', 'dist', 'out', 'build', 'coverage', '.next', '.git', 'vendor', 'target', '__pycache__']);
const binaryExts = new Set(['.png', '.jpg', '.jpeg', '.gif', '.ico', '.webp', '.pdf', '.zip', '.7z', '.gz', '.exe', '.dll', '.so', '.dylib', '.wasm', '.woff', '.woff2', '.ttf', '.eot', '.mp3', '.mp4', '.mov', '.lock']);

function globToRegExp(pattern: string): RegExp {
  const parts = pattern.replaceAll('\\', '/').split(',').map(p => p.trim()).filter(Boolean);
  const body = parts.map(p => {
    let out = '';
    for (let i = 0; i < p.length; i++) {
      const c = p[i];
      if (c === '*') {
        if (p[i + 1] === '*') {
          i++;
          if (p[i + 1] === '/') { i++; out += '(?:.*/)?'; }
          else out += '.*';
        } else out += '[^/]*';
      } else if (c === '?') out += '[^/]';
      else out += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
    return '(?:' + out + ')';
  }).join('|');
  return new RegExp('^(?:' + body + ')$', 'i');
}

function matchFilter(rel: string, include?: string, exclude?: string) {
  if (include?.trim()) {
    const re = globToRegExp(include);
    const base = rel.split('/').at(-1) || rel;
    if (!re.test(rel) && !re.test(base)) return false;
  }
  if (exclude?.trim()) {
    const re = globToRegExp(exclude);
    const base = rel.split('/').at(-1) || rel;
    if (re.test(rel) || re.test(base)) return false;
  }
  return true;
}

export function compileSearchPattern(opts: SearchOptions): RegExp {
  if (typeof opts.query !== 'string' || !opts.query.trim() || opts.query.length > 1000) {
    throw new Error('Enter a search query');
  }
  const source = opts.regex ? opts.query : opts.query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const wrapped = opts.wholeWord && !opts.regex ? `(?<![\\w$])(?:${source})(?![\\w$])` : source;
  try {
    return new RegExp(wrapped, opts.caseSensitive ? 'g' : 'gi');
  } catch {
    throw new Error('Invalid regular expression');
  }
}

async function collectFiles(root: string): Promise<string[]> {
  const out: string[] = [];
  async function walk(dir: string, depth: number) {
    if (depth > 9 || out.length >= 2500) return;
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      if (out.length >= 2500) break;
      if (e.name.startsWith('.') || e.isSymbolicLink() || ignoredDirs.has(e.name)) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await walk(full, depth + 1);
      else if (e.isFile() && !binaryExts.has(path.extname(e.name).toLowerCase())) {
        out.push(path.relative(root, full).replaceAll('\\', '/'));
      }
    }
  }
  await walk(root, 0);
  return out.sort();
}

function findMatches(content: string, pattern: RegExp, limit: number): SearchMatch[] {
  const matches: SearchMatch[] = [];
  const lines = content.split(/\r?\n/);
  pattern.lastIndex = 0;
  for (let i = 0; i < lines.length && matches.length < limit; i++) {
    const line = lines[i];
    const ranges: [number, number][] = [];
    pattern.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = pattern.exec(line)) !== null) {
      ranges.push([m.index, m[0].length]);
      if (m[0].length === 0) pattern.lastIndex++;
      if (ranges.length >= 40) break;
    }
    if (ranges.length) matches.push({
      line: i + 1,
      column: ranges[0][0] + 1,
      length: ranges[0][1],
      text: line.slice(0, 600),
      ranges,
    });
  }
  return matches;
}

export async function searchWorkspace(root: string, opts: SearchOptions) {
  const pattern = compileSearchPattern(opts);
  const allowed = opts.files?.length ? new Set(opts.files.map(f => f.replaceAll('\\', '/'))) : null;
  const files = allowed ? [...allowed] : await collectFiles(root);
  const maxMatches = Math.min(Math.max(opts.maxMatches || 1500, 1), 3000);
  const results: SearchFileResult[] = [];
  let total = 0;
  let scanned = 0;

  for (const rel of files) {
    if (total >= maxMatches) break;
    if (rel.length > 260 || rel.split('/').some(p => p === '..' || p.startsWith('.'))) continue;
    if (!matchFilter(rel, opts.include, opts.exclude)) continue;
    const full = path.join(root, rel);
    const stat = await fs.stat(full).catch(() => null);
    if (!stat || !stat.isFile() || stat.size > 500000) continue;
    const content = await fs.readFile(full, 'utf8').catch(() => '');
    if (content.includes('\0')) continue;
    scanned++;
    const matches = findMatches(content, pattern, maxMatches - total);
    if (matches.length) {
      results.push({ path: rel, matches });
      total += matches.reduce((n, m) => n + m.ranges.length, 0);
    }
  }
  return { files: results, totalMatches: total, truncated: total >= maxMatches, scanned };
}

export async function replaceWorkspace(root: string, opts: SearchOptions & { replacement: string }) {
  if (typeof opts.replacement !== 'string' || opts.replacement.length > 20000) throw new Error('Invalid replacement text');
  const pattern = compileSearchPattern(opts);
  const allowed = opts.files?.length ? new Set(opts.files.map(f => f.replaceAll('\\', '/'))) : null;
  const files = allowed ? [...allowed] : await collectFiles(root);
  const changed: string[] = [];
  let replacements = 0;

  for (const rel of files) {
    if (rel.length > 260 || rel.split('/').some(p => p === '..' || p.startsWith('.'))) continue;
    if (!matchFilter(rel, opts.include, opts.exclude)) continue;
    const full = path.join(root, rel);
    const stat = await fs.stat(full).catch(() => null);
    if (!stat || !stat.isFile() || stat.size > 500000) continue;
    const content = await fs.readFile(full, 'utf8').catch(() => '');
    if (content.includes('\0')) continue;
    pattern.lastIndex = 0;
    const repl = opts.regex ? opts.replacement : opts.replacement.replaceAll('$', '$$$$');
    const count = [...content.matchAll(new RegExp(pattern.source, pattern.flags))].length;
    if (!count) continue;
    const next = content.replace(pattern, repl);
    if (next === content) continue;
    await fs.writeFile(full, next, 'utf8');
    changed.push(rel);
    replacements += count;
  }
  return { changed, replacements };
}
