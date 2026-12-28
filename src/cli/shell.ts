import { existsSync, readdirSync, readFileSync, statSync, writeSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { BrandSchema, type Brand } from '../core/schema.ts';
import { explain, readStories } from '../core/story.ts';
import type { Check } from '../qa/types.ts';
import { Stage, type GL } from '../render/video.ts';
import { findBrowser } from './machine.ts';
import type { Job, Shop } from './produce.ts';

/** Exit codes are part of the interface: agents branch on them. */
export const EXIT = { ok: 0, usage: 1, input: 2, render: 3, quality: 4 } as const;

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// paths are read from where the command was typed; Remotion looks for its browser from the project folder
const CWD = process.env.INIT_CWD && process.env.npm_lifecycle_event ? process.env.INIT_CWD : process.cwd();
process.chdir(ROOT);
// settings of this machine (see .env.example) never belong in a story
if (existsSync(path.join(ROOT, '.env'))) process.loadEnvFile(path.join(ROOT, '.env'));
export const here = (p: string): string => path.resolve(CWD, p);
export const show = (p: string): string => {
  const rel = path.relative(CWD, p);
  return rel && !rel.startsWith('..') ? rel : p;
};

const OPTIONS = {
  json: { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h', default: false },
  input: { type: 'string', short: 'i', multiple: true }, only: { type: 'string' }, out: { type: 'string', short: 'o' },
  template: { type: 'string', short: 't' }, theme: { type: 'string' }, id: { type: 'string' }, kind: { type: 'string', short: 'k' }, voice: { type: 'string' },
  draft: { type: 'boolean', default: false }, fresh: { type: 'boolean', default: false }, force: { type: 'boolean', default: false }, 'no-voice': { type: 'boolean', default: false },
  'no-fix': { type: 'boolean', default: false }, 'skip-frame-checks': { type: 'boolean', default: false }, 'skip-voice': { type: 'boolean', default: false }, video: { type: 'boolean', default: false }, mix: { type: 'boolean', default: false }, check: { type: 'boolean', default: false },
  gl: { type: 'string' }, browser: { type: 'string' }, concurrency: { type: 'string' },
  file: { type: 'string' }, depth: { type: 'string' }, source: { type: 'string' }, license: { type: 'string' }, author: { type: 'string' }, url: { type: 'string' }, tags: { type: 'string' }, title: { type: 'string' },
  'post-id': { type: 'string' }, platform: { type: 'string' }, date: { type: 'string' }, map: { type: 'string', multiple: true }, followers: { type: 'string' },
  from: { type: 'string' }, days: { type: 'string' }, 'per-day': { type: 'string' }, last: { type: 'string' }, format: { type: 'string' }, verdict: { type: 'string' }, by: { type: 'string' }, notes: { type: 'string' },
} as const;

const parse = () => {
  try {
    return parseArgs({ allowPositionals: true, options: OPTIONS });
  } catch (e) {
    process.stderr.write(`error: ${(e as Error).message}\nrun \`npx reels --help\`\n`);
    process.exit(EXIT.usage);
  }
};
export const { values: flag, positionals } = parse();
export const command = positionals[0];
const json = flag.json!;

/** A pipe takes 64 KB at a time and the end of the process does not wait for the rest: a long answer would arrive cut. */
const nap = new Int32Array(new SharedArrayBuffer(4));
const write = (fd: 1 | 2, text: string): void => {
  const b = Buffer.from(text);
  for (let i = 0; i < b.length; ) {
    try {
      i += writeSync(fd, b, i);
    } catch (e) {
      const why = (e as NodeJS.ErrnoException).code;
      if (why === 'EPIPE' || why === 'EOF') return; // whoever was reading has left
      if (why !== 'EAGAIN') throw e;
      Atomics.wait(nap, 0, 0, 4);
    }
  }
};
export const say = (text: string): void => write(1, `${text}\n`);
export const log = (m: string): void => write(2, `${m}\n`);
export const print = (data: unknown, text: string): void => say(json ? JSON.stringify(data, null, 2) : text);
export const fail = (code: number, message: string, extra: { issues?: string[]; hint?: string } = {}): never => {
  if (json) say(JSON.stringify({ ok: false, code, error: message, ...extra }, null, 2));
  else log([`error: ${message}`, ...(extra.issues ?? []).map((i) => `   ${i}`), ...(extra.hint ? [`   ${extra.hint}`] : [])].join('\n'));
  process.exit(code);
};

export const mark = { pass: 'ok  ', warn: 'warn', fail: 'FAIL' } as const;
export const lines = (checks: Check[], all = false): string =>
  checks.filter((c) => all || c.level !== 'pass').map((c) => `   ${mark[c.level]} ${c.id}: ${c.message}${c.value !== undefined && !c.message.includes(String(c.value)) ? ` (${c.value})` : ''}${c.hint ? `. ${c.hint}` : ''}`).join('\n');

export const loadBrand = (): Brand => {
  const r = BrandSchema.safeParse(JSON.parse(readFileSync(path.join(ROOT, 'config/brand.json'), 'utf8')));
  if (!r.success) return fail(EXIT.input, 'config/brand.json is not valid', { issues: explain(r.error) });
  return r.data;
};

/** Files named with --input or on their own. Folders stand for all their JSON files, "-" for stdin. */
export const inputs = (): string[] => [...(flag.input ?? []), ...positionals.slice(1)];

export const loadJobs = (args = inputs()): Job[] => {
  if (!args.length) return fail(EXIT.usage, 'which story? Use --input story.json');
  const files = args.flatMap((a) => {
    if (a === '-') return ['-'];
    const f = existsSync(here(a)) ? here(a) : path.join(ROOT, a);
    if (!existsSync(f)) return fail(EXIT.input, `${a} does not exist`);
    return statSync(f).isDirectory() ? readdirSync(f).filter((n) => n.endsWith('.json')).sort().map((n) => path.join(f, n)) : [f];
  });
  const jobs = files.flatMap((f): Job[] => {
    const label = f === '-' ? 'the story on stdin' : path.basename(f);
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(f === '-' ? 0 : f, 'utf8'));
    } catch (e) {
      return fail(EXIT.input, `${label} is not valid JSON: ${(e as Error).message}`);
    }
    const r = readStories(raw);
    if (!r.ok) return fail(EXIT.input, `${label} does not follow the format`, { issues: r.issues, hint: 'docs/STORY_FORMAT.md explains every field; `npx reels new` prints a skeleton' });
    return r.stories.map((story) => ({ story, base: f === '-' ? CWD : path.dirname(f), source: f === '-' ? 'stdin' : f }));
  });
  const twice = jobs.find((j, i) => jobs.findIndex((k) => k.story.id === j.story.id) !== i);
  if (twice) return fail(EXIT.input, `two stories share the id "${twice.story.id}"`, { hint: 'an id is for ever: it links the film with its statistics' });
  const only = flag.only?.split(',').map((s) => s.trim());
  const chosen = only ? jobs.filter((j) => only.includes(j.story.id)) : jobs;
  if (!chosen.length) return fail(EXIT.input, `no story matches --only ${flag.only}`);
  return chosen;
};

export const openShop = (out = flag.out ? here(flag.out) : path.join(ROOT, 'out')): Shop => {
  const cache = path.join(ROOT, '.cache');
  const n = flag.concurrency ?? process.env.REELS_CONCURRENCY;
  const concurrency = n ? Number(n) : null;
  if (concurrency !== null && !(concurrency >= 1)) return fail(EXIT.usage, '--concurrency needs a number');
  const stage = new Stage({ root: ROOT, cache, gl: (flag.gl as GL) ?? (process.env.REELS_GL as GL) ?? 'angle', browser: flag.browser ? here(flag.browser) : findBrowser(ROOT), concurrency, log });
  return { root: ROOT, cache, out, brand: loadBrand(), stage, log };
};
