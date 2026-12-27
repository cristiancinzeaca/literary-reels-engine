import { strip } from '../core/schema.ts';

/** Words that carry meaning, without accents. */
const COMMON = new Set('a al algo ante aquel aun aunque cada como con cual cuando de del desde donde el ella ellos en era eres es esa ese eso esta este esto fue ha hace han hasta hay he la las le les lo los mas me mi mis mucho muy nada ni no nos o para pero por porque que quien se ser si sin sobre son su sus tal tambien te tiene todo tu tus un una uno unos y ya yo'.split(' '));
const words = (s: string): string[] => strip(s.replace(/[^\p{L}\p{N}\s]/gu, ' ')).split('-').filter((w) => w.length > 1);
const stem = (w: string): string => (w.length > 5 ? w.replace(/(mente|ciones|cion|ados|adas|ado|ada|idos|idas|ido|ida|ando|iendo|aron|ieron|aba|ia|as|es|os|a|e|o|s)$/, '') : w);

/** 0 = nothing in common, 1 = the same line. */
export const similarity = (a: string, b: string): number => {
  const [x, y] = [words(a), words(b)];
  if (!x.length || !y.length) return 0;
  if (x.join(' ') === y.join(' ')) return 1;
  const key = (l: string[]) => new Set(l.filter((w) => !COMMON.has(w)).map(stem));
  const [p, q] = [key(x), key(y)];
  if (Math.min(p.size, q.size) < 2) return 0;
  const shared = [...p].filter((w) => q.has(w)).length;
  const dice = (2 * shared) / (p.size + q.size);
  // the same skeleton counts too: "nunca X, siempre Y"
  const grams = (l: string[]) => new Set(l.slice(0, -1).map((w, i) => `${w} ${l[i + 1]}`));
  const [g, h] = [grams(x), grams(y)];
  const order = g.size && h.size ? (2 * [...g].filter((w) => h.has(w)).length) / (g.size + h.size) : 0;
  return Math.min(1, dice * 0.7 + order * 0.3);
};

export type Echo = { line: string; other: string; film: string; score: number };

/** The closest thing already said in earlier films. */
export const closest = (lines: readonly string[], films: readonly { id: string; lines: readonly string[] }[]): Echo | null => {
  let best: Echo | null = null;
  for (const line of lines) for (const f of films) for (const other of f.lines) {
    const score = similarity(line, other);
    if (!best || score > best.score) best = { line, other, film: f.id, score };
  }
  return best && best.score > 0 ? best : null;
};
