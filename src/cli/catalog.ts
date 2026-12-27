import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Brand, Story, TemplateId } from '../core/schema.ts';
import type { Ledger } from '../editorial/ledger.ts';
import type { Level } from '../qa/types.ts';
import type { Result } from './produce.ts';

/** out/index.json: one entry per film, with paths relative to out/. This is what an agent should read. */
export type IndexEntry = {
  id: string;
  title: string;
  status: Level;
  template: TemplateId | null;
  theme: string;
  seconds: number | null;
  date?: string;
  hash: string;
  source: string;
  updated: string;
  aiLabel: boolean;
  problems: string[];
  files: { video: string; cover: string; subtitles: string; post: string; report: string; story: string } | null;
};
type Index = { updated: string; films: IndexEntry[] };

export const readIndex = (out: string): Index => {
  const f = path.join(out, 'index.json');
  return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as Index) : { updated: '', films: [] };
};

/** Same story, same brand and same code give the same film: that is how a batch knows what is already done. */
export const storyHash = (story: Story, brand: Brand, code: string): string => createHash('sha256').update(JSON.stringify([story, brand, code])).digest('hex').slice(0, 16);

export const updateIndex = (out: string, r: Result, o: { hash: string; source: string; date?: string }): void => {
  const index = readIndex(out);
  const rel = (f: string) => path.relative(out, f).split(path.sep).join('/');
  const entry: IndexEntry = {
    id: r.id, title: r.title, status: r.status, template: r.template, theme: r.theme, seconds: r.seconds, date: o.date, hash: o.hash, source: o.source, updated: new Date().toISOString(), aiLabel: r.aiLabel?.needed ?? false,
    problems: r.technical.checks.filter((c) => c.level === 'fail').map((c) => `${c.id}: ${c.message}`),
    files: r.files ? { video: rel(r.files.video), cover: rel(r.files.cover), subtitles: rel(r.files.subtitles), post: rel(r.files.post), report: rel(r.files.report), story: rel(r.files.story) } : null,
  };
  const at = index.films.findIndex((f) => f.id === r.id);
  if (at >= 0) index.films[at] = entry;
  else index.films.push(entry);
  index.updated = entry.updated;
  mkdirSync(out, { recursive: true });
  const f = path.join(out, 'index.json');
  writeFileSync(`${f}.part`, `${JSON.stringify(index, null, 2)}\n`);
  renameSync(`${f}.part`, f);
};

/** Everything needed to publish by hand or with a scheduler, in the order of the calendar. */
export const exportPosts = (out: string, ledger: Ledger, format: 'csv' | 'json' | 'md', only?: string[]): { text: string; count: number } => {
  const films = readIndex(out).films.filter((f) => f.status !== 'fail' && f.files && (!only || only.includes(f.id))).sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || a.id.localeCompare(b.id));
  const rows = films.map((f) => {
    const story = JSON.parse(readFileSync(path.join(out, f.files!.story), 'utf8')) as Story;
    const past = ledger.films.find((x) => x.id === f.id);
    return {
      date: f.date ?? '', id: f.id, title: f.title, theme: f.theme, template: f.template ?? '', seconds: f.seconds ?? 0, video: path.join(out, f.files!.video), cover: path.join(out, f.files!.cover),
      description: story.facebook?.description ?? '', hashtags: (story.facebook?.hashtags ?? []).map((h) => `#${h.replace(/^#/, '')}`).join(' '),
      ai_label: f.aiLabel ? 'yes' : 'no', technical: f.status, review: past?.review?.verdict ?? 'pending', published: past?.publications.map((p) => `${p.platform} ${p.date}`).join('; ') ?? '',
    };
  });
  if (format === 'json') return { text: JSON.stringify(rows, null, 2), count: rows.length };
  if (format === 'md') return { text: rows.map((r) => `## ${r.date ? `${r.date} · ` : ''}${r.title}\n\n${r.description}\n\n${r.hashtags}\n\n- Vídeo: ${r.video}\n- Etiqueta de IA: ${r.ai_label === 'yes' ? 'sí' : 'no'}\n- Revisión: ${r.review}`).join('\n\n'), count: rows.length };
  const cell = (v: unknown) => (/[",\n;]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const names = ['date', 'id', 'title', 'theme', 'template', 'seconds', 'video', 'cover', 'description', 'hashtags', 'ai_label', 'technical', 'review', 'published'] as const;
  return { text: [names.join(','), ...rows.map((r) => names.map((n) => cell(r[n])).join(','))].join('\n'), count: rows.length };
};
