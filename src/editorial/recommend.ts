import { rng } from '../core/math.ts';
import { EMOTIONS, TEMPLATES, THEMES, type TemplateId, type ThemeId } from '../core/schema.ts';
import { TEMPLATE_META, THEME_PLAN } from '../core/templates.ts';
import type { FilmRecord, Ledger, Metrics } from './ledger.ts';

/*
 * The honest part of the machine. With few films every pattern is an accident, so below these numbers
 * it refuses to conclude and says what to try next instead.
 */
export const EVIDENCE = {
  /** Films with usable numbers before anything is compared. */
  films: 12,
  /** Films on each side of a comparison. */
  group: 4,
  /** People (or plays) a film needs before its rates mean anything. */
  audience: 200,
  /** Days since publication: a reel keeps circulating for a while. */
  days: 3,
} as const;

const INDICATORS = {
  shares: { label: 'shares per 1,000 people', of: (m: Metrics, base: number) => (m.shares === undefined ? undefined : (m.shares / base) * 1000) },
  retention: { label: 'average share of the film watched', of: (m: Metrics) => m.retention },
  follows: { label: 'new followers per 1,000 people', of: (m: Metrics, base: number) => (m.follows === undefined ? undefined : (m.follows / base) * 1000) },
  comments: { label: 'comments per 1,000 people', of: (m: Metrics, base: number) => (m.comments === undefined ? undefined : (m.comments / base) * 1000) },
} as const;
export type IndicatorId = keyof typeof INDICATORS;

const DIMENSIONS: Record<string, (f: FilmRecord) => string[]> = {
  theme: (f) => [f.theme],
  template: (f) => [f.template],
  emotion: (f) => f.emotion,
  voice: (f) => [f.narrated ? 'with voice' : 'without voice'],
  length: (f) => [f.seconds < 16 ? 'under 16 s' : f.seconds <= 20 ? '16-20 s' : 'over 20 s'],
};

export type Finding = {
  indicator: IndicatorId;
  dimension: string;
  value: string;
  films: number;
  median: number;
  others: number;
  /** Probability of a difference this large by chance alone. */
  chance: number;
  evidence: 'moderate' | 'weak' | 'none';
  text: string;
};
export type Advice = {
  basis: { films: number; published: number; withNumbers: number; usable: number; excluded: { id: string; why: string }[] };
  enough: boolean;
  summary: string;
  findings: Finding[];
  explore: { theme: ThemeId; template: TemplateId; why: string }[];
  coverage: { themes: Record<string, number>; templates: Record<string, number>; emotions: Record<string, number>; voice: Record<string, number> };
};

const median = (x: number[]): number => {
  const s = [...x].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** How often would shuffled labels give a gap in mean rank as large as the real one? */
const chanceOf = (a: number[], b: number[], seed: number): number => {
  const all = [...a, ...b];
  const order = all.map((v, i) => ({ v, i })).sort((x, y) => x.v - y.v);
  const rank = new Array<number>(all.length);
  for (let i = 0; i < order.length; ) {
    let j = i;
    while (j + 1 < order.length && order[j + 1]!.v === order[i]!.v) j++;
    for (let k = i; k <= j; k++) rank[order[k]!.i] = (i + j) / 2;
    i = j + 1;
  }
  const gap = (r: number[]) => {
    const p = r.slice(0, a.length).reduce((s, v) => s + v, 0) / a.length;
    const q = r.slice(a.length).reduce((s, v) => s + v, 0) / b.length;
    return Math.abs(p - q);
  };
  const real = gap(rank);
  const r = rng(seed);
  const n = 4000;
  let hits = 0;
  const x = [...rank];
  for (let t = 0; t < n; t++) {
    for (let i = x.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [x[i], x[j]] = [x[j]!, x[i]!];
    }
    if (gap(x) >= real - 1e-9) hits++;
  }
  return (hits + 1) / (n + 1);
};

const count = (keys: readonly string[], values: string[]): Record<string, number> => Object.fromEntries(keys.map((k) => [k, values.filter((v) => v === k).length]));

export const recommend = (l: Ledger, now = new Date()): Advice => {
  const films = l.films.filter((f) => f.status === 'ready');
  const excluded: { id: string; why: string }[] = [];
  const usable: { f: FilmRecord; m: Metrics; base: number }[] = [];
  for (const f of films) {
    const m = f.metrics.at(-1);
    if (!m) continue;
    const base = m.reach ?? m.views;
    const first = f.publications.map((p) => p.date).sort()[0];
    const age = first ? (new Date(m.capturedAt).getTime() - new Date(first).getTime()) / 86400000 : null;
    if (base === undefined) excluded.push({ id: f.id, why: 'no reach or views' });
    else if (base < EVIDENCE.audience) excluded.push({ id: f.id, why: `only ${base} people` });
    else if (age !== null && age < EVIDENCE.days) excluded.push({ id: f.id, why: `measured ${Math.max(0, Math.round(age))} days after publishing` });
    else usable.push({ f, m, base });
  }

  const findings: Finding[] = [];
  const enough = usable.length >= EVIDENCE.films;
  if (enough) {
    const tests: Omit<Finding, 'evidence' | 'text'>[] = [];
    for (const [id, ind] of Object.entries(INDICATORS) as [IndicatorId, (typeof INDICATORS)[IndicatorId]][]) {
      const scored = usable.map((u) => ({ f: u.f, v: ind.of(u.m, u.base) })).filter((x): x is { f: FilmRecord; v: number } => x.v !== undefined);
      if (scored.length < EVIDENCE.films) continue;
      for (const [dimension, of] of Object.entries(DIMENSIONS)) for (const value of new Set(scored.flatMap((x) => of(x.f)))) {
        const a = scored.filter((x) => of(x.f).includes(value)).map((x) => x.v);
        const b = scored.filter((x) => !of(x.f).includes(value)).map((x) => x.v);
        if (a.length < EVIDENCE.group || b.length < EVIDENCE.group) continue;
        tests.push({ indicator: id, dimension, value, films: a.length, median: median(a), others: median(b), chance: chanceOf(a, b, 7 + tests.length) });
      }
    }
    for (const t of tests) {
      // many comparisons at once always produce a few "winners"
      const evidence = t.chance < 0.05 / Math.max(1, tests.length / 4) ? 'moderate' : t.chance < 0.05 ? 'weak' : 'none';
      if (evidence === 'none') continue;
      const show = (v: number) => (t.indicator === 'retention' ? `${Math.round(v * 100)} %` : v.toFixed(1));
      findings.push({ ...t, evidence, text: `${t.dimension} "${t.value}": ${show(t.median)} against ${show(t.others)} in the rest (${INDICATORS[t.indicator].label}, ${t.films} films; ${(t.chance * 100).toFixed(1)} % likely to be chance)` });
    }
    findings.sort((a, b) => a.chance - b.chance);
  }

  const coverage = {
    themes: count(THEMES, films.map((f) => f.theme)),
    templates: count(TEMPLATES, films.map((f) => f.template)),
    emotions: count(EMOTIONS, films.flatMap((f) => f.emotion)),
    voice: count(['with voice', 'without voice'], films.map((f) => (f.narrated ? 'with voice' : 'without voice'))),
  };
  const good = new Set(findings.filter((f) => f.evidence === 'moderate' && f.median > f.others).map((f) => `${f.dimension}:${f.value}`));
  const explore = [...THEMES]
    .sort((a, b) => coverage.themes[a]! - coverage.themes[b]!)
    .slice(0, 5)
    .map((theme) => {
      const pool = THEME_PLAN[theme].templates.filter((t) => TEMPLATE_META[t].images !== 'required');
      const template = [...(pool.length ? pool : THEME_PLAN[theme].templates)].sort((a, b) => coverage.templates[a]! - coverage.templates[b]!)[0]!;
      return { theme, template, why: `films on this theme: ${coverage.themes[theme]}; with this template: ${coverage.templates[template]}${good.has(`template:${template}`) ? '; the template is doing well' : ''}` };
    });

  const published = films.filter((f) => f.publications.length).length;
  const withNumbers = films.filter((f) => f.metrics.length).length;
  return {
    basis: { films: films.length, published, withNumbers, usable: usable.length, excluded },
    enough,
    summary: !enough
      ? `Not enough data to recommend by results: ${usable.length} ${usable.length === 1 ? 'film' : 'films'} with usable numbers, ${EVIDENCE.films} are needed. Until then, vary: the suggestions below only fill gaps in what has been tried.`
      : findings.length
        ? `${findings.length} differences stand out from chance among ${usable.length} films. "weak" means repeat before believing it.`
        : `${usable.length} films compared and no difference that can be told apart from chance. Keep varying.`,
    findings: findings.slice(0, 12),
    explore,
    coverage,
  };
};
