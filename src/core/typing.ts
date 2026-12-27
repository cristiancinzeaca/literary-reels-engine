import { parseChars } from './markup.ts';
import { rng } from './math.ts';

/**
 * The typewriter types like a person: uneven rhythm, a breath after punctuation,
 * and when it regrets a word it goes back and crosses it out with x's.
 * The same plan drives the picture and the sound, so every clack is in sync.
 */
export type Stroke = {
  t: number;
  ch: string;
  row: number;
  col: number;
  kind: 'key' | 'space' | 'x' | 'return';
  beat: number;
};

export type TypingPlan = { strokes: Stroke[]; duration: number; rows: number };

export const TYPING_COLS = 21;

/** Splits one beat into rows of at most `cols` cells without cutting words. */
export const rowsOf = (src: string, cols = TYPING_COLS) => {
  type Cell = { c: string; strike: boolean };
  const words: Cell[][] = [];
  const brk: boolean[] = [];
  let cur: Cell[] = [];
  let pending = false;
  const flush = () => {
    if (!cur.length) return;
    words.push(cur);
    brk.push(pending);
    cur = [];
    pending = false;
  };
  for (const ch of parseChars(src)) {
    if (ch.c === '|') {
      flush();
      pending = true;
    } else if (/\s/.test(ch.c)) flush();
    else cur.push({ c: ch.c, strike: ch.strike });
  }
  flush();
  const rows: Cell[][] = [[]];
  words.forEach((w, i) => {
    let row = rows[rows.length - 1]!;
    const need = w.length + (row.length ? 1 : 0);
    if ((brk[i] && row.length) || (row.length && row.length + need > cols)) {
      row = [];
      rows.push(row);
    }
    if (row.length) {
      const prev = row[row.length - 1]!;
      row.push({ c: ' ', strike: prev.strike && w[0]!.strike });
    }
    row.push(...w);
  });
  return rows;
};

export const planTyping = (
  src: string,
  opts: { beat: number; seed: number; firstRow: number; quick?: boolean; cols?: number; /** Seconds before crossing a word out. */ regret?: number },
): TypingPlan => {
  const r = rng(opts.seed * 7919 + opts.beat * 104729 + 13);
  const rows = rowsOf(src, opts.cols);
  const base = opts.quick ? 0.054 : 0.068;
  const strokes: Stroke[] = [];
  let t = 0;
  const push = (kind: Stroke['kind'], ch: string, row: number, col: number, dt: number) => {
    strokes.push({ t, ch, row: row + opts.firstRow, col, kind, beat: opts.beat });
    t += dt;
  };
  rows.forEach((row, ri) => {
    let regretFrom = -1;
    row.forEach((cell, ci) => {
      const jitter = r.range(0.72, 1.4);
      const slow = /[,;:]/.test(cell.c) ? 0.12 : /[.!?…]/.test(cell.c) ? 0.16 : 0;
      push(cell.c === ' ' ? 'space' : 'key', cell.c, ri, ci, base * jitter + slow);
      if (cell.strike && regretFrom < 0) regretFrom = ci;
      const next = row[ci + 1];
      if (cell.strike && (!next || !next.strike)) {
        t += opts.regret ?? (opts.quick ? 0.36 : 0.6); // the hesitation is the story
        for (let k = regretFrom; k <= ci; k++) {
          if (row[k]!.c !== ' ') push('x', 'x', ri, k, 0.05 * r.range(0.85, 1.2));
        }
        t += opts.quick ? 0.16 : 0.34;
        regretFrom = -1;
      }
    });
    if (ri < rows.length - 1) push('return', '', ri, row.length, 0.36);
  });
  return { strokes, duration: t, rows: rows.length };
};
