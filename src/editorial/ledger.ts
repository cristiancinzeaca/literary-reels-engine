import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { EmotionId, StyleId, TemplateId, ThemeId } from '../core/schema.ts';

/** What Meta says about one film on one day. Every number is optional: absent means unknown, never zero. */
export type Metrics = {
  capturedAt: string;
  source: string;
  views?: number;
  reach?: number;
  shares?: number;
  comments?: number;
  reactions?: number;
  saves?: number;
  watchSeconds?: number;
  averageWatchSeconds?: number;
  /** Average share of the film that was watched, 0-1 (more than 1 when people replay it). */
  retention?: number;
  follows?: number;
};
export const METRIC_KEYS = ['views', 'reach', 'shares', 'comments', 'reactions', 'saves', 'watchSeconds', 'averageWatchSeconds', 'retention', 'follows'] as const satisfies readonly (keyof Metrics)[];

export type Publication = { platform: 'facebook' | 'instagram' | 'other'; date: string; postId?: string; url?: string };
export type FilmRecord = {
  id: string;
  title: string;
  theme: ThemeId;
  emotion: EmotionId[];
  style?: StyleId;
  template: TemplateId;
  /** Every line of the story, to notice repetitions. */
  lines: string[];
  seconds: number;
  narrated: boolean;
  music: string | null;
  status: 'ready' | 'rejected';
  renderedAt: string;
  planned?: string;
  description: string;
  hashtags: string[];
  publications: Publication[];
  metrics: Metrics[];
  review?: { verdict: 'approved' | 'rejected'; by: string; notes: string; at: string };
};
export type Ledger = { version: 1; films: FilmRecord[]; followers: { date: string; count: number }[] };

export const ledgerPath = (root: string): string => (process.env.REELS_LEDGER ? path.resolve(root, process.env.REELS_LEDGER) : path.join(root, 'editorial/ledger.json'));

export const readLedger = (root: string): Ledger => {
  const f = ledgerPath(root);
  if (!existsSync(f)) return { version: 1, films: [], followers: [] };
  const l = JSON.parse(readFileSync(f, 'utf8')) as Ledger;
  if (l.version !== 1 || !Array.isArray(l.films)) throw new Error(`${path.relative(root, f)} is not a ledger of this version`);
  return { ...l, followers: l.followers ?? [] };
};

/** Written to a temporary file first: a stopped process never leaves half a history. */
export const writeLedger = (root: string, l: Ledger): void => {
  const f = ledgerPath(root);
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(`${f}.part`, `${JSON.stringify(l, null, 2)}\n`);
  renameSync(`${f}.part`, f);
};

/** A film rendered again keeps its publications and its numbers. */
export const remember = (l: Ledger, film: Omit<FilmRecord, 'publications' | 'metrics' | 'review'>): void => {
  const old = l.films.find((x) => x.id === film.id);
  const next: FilmRecord = { ...film, publications: old?.publications ?? [], metrics: old?.metrics ?? [], review: old?.review };
  if (old) l.films[l.films.indexOf(old)] = next;
  else l.films.push(next);
};

/** Templates in the order in which they were used, oldest first. */
export const usedTemplates = (l: Ledger, except: readonly string[] = []): TemplateId[] =>
  l.films.filter((f) => f.status === 'ready' && !except.includes(f.id)).sort((a, b) => (a.planned ?? a.renderedAt).localeCompare(b.planned ?? b.renderedAt)).map((f) => f.template);
