import { parseWords, type Run, type Word } from '../../core/markup.ts';
import { FAMILY, type FontKey } from './fonts.ts';

export type Face = { font: FontKey; weight?: number; italic?: boolean; tracking?: number };
export type Rect = { x: number; y: number; w: number; h: number };

export type BlockSpec = {
  beat: number;
  text: string;
  face: Face;
  /** Size relative to the other blocks of the same stack. */
  scale: number;
  leading?: number;
  align?: 'left' | 'center' | 'right';
  maxLines?: number;
  /** Space above this block, in multiples of its own size. */
  before?: number;
  indent?: number;
  /** false: opening marks stay inside, for text that has a box around it. */
  hang?: boolean;
};

export type PlacedRun = Run & { x: number; w: number };
export type PlacedWord = { beat: number; index: number; line: number; runs: PlacedRun[]; text: string; strike: boolean; x: number; y: number; w: number; size: number; face: Face };
export type PlacedBlock = { beat: number; words: PlacedWord[]; size: number; lines: number; rect: Rect };

let measurer: CanvasRenderingContext2D | null = null;
const ctx2d = (): CanvasRenderingContext2D => {
  if (!measurer) measurer = document.createElement('canvas').getContext('2d')!;
  return measurer;
};

export const applyFace = (ctx: CanvasRenderingContext2D, face: Face, size: number, italic = false): void => {
  const it = (face.italic ?? false) !== italic;
  ctx.font = `${it ? 'italic ' : ''}${face.weight ?? 400} ${size}px "${FAMILY[face.font]}"`;
  ctx.letterSpacing = `${((face.tracking ?? 0) * size).toFixed(3)}px`;
  ctx.fontKerning = 'normal';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
};

const measure = (face: Face, size: number, text: string, italic: boolean): number => {
  const ctx = ctx2d();
  applyFace(ctx, face, size, italic);
  return ctx.measureText(text).width;
};

/** Words that should not be left hanging at the end of a line in Spanish. */
const CLINGY = new Set('a al ante con de del el en es la las le les lo los me mi mis ni no o para por que se sin su sus te tu tus un una y ya más muy como cuando donde si'.split(' '));
const HANGING = /^[«“"'‘¿¡(—–-]/;

/** Least-ragged line breaking (dynamic programming), with Spanish penalties. */
const breakLines = (words: { w: Word; width: number }[], space: number, max: number, maxLines: number, firstExtra = 0): number[][] | null => {
  const n = words.length;
  const cost = new Array<number>(n + 1).fill(Infinity);
  const back = new Array<number>(n + 1).fill(-1);
  const count = new Array<number>(n + 1).fill(0);
  cost[0] = 0;
  const total = words.reduce((s, x) => s + x.width + space, 0);
  const ideal = Math.min(max, total / Math.ceil(total / max));
  for (let i = 0; i < n; i++) {
    if (cost[i] === Infinity) continue;
    let width = 0;
    for (let j = i; j < n; j++) {
      if (j > i && words[j]!.w.breakBefore) break;
      width += words[j]!.width + (j > i ? space : 0) - (j === 0 ? firstExtra : 0);
      if (width > max && j > i) break;
      if (width > max * 1.001) return null; // a single word does not fit
      const last = j === n - 1;
      const forced = !last && words[j + 1]!.w.breakBefore;
      const slack = (Math.max(ideal, width) - width) / max;
      let c = forced ? 0 : (last ? 0.35 : 1) * slack * slack * 10;
      if (!last && !forced && CLINGY.has(words[j]!.w.text.toLowerCase())) c += 0.7;
      if (last && i > 0 && j === i && words[j]!.w.text.length < 6 && !words[i]!.w.breakBefore) c += 0.9; // widow
      if (cost[i]! + c + 0.12 < cost[j + 1]!) {
        cost[j + 1] = cost[i]! + c + 0.12;
        back[j + 1] = i;
        count[j + 1] = count[i]! + 1;
      }
    }
  }
  if (cost[n] === Infinity || count[n]! > maxLines) return null;
  const lines: number[][] = [];
  for (let e = n; e > 0; e = back[e]!) lines.unshift(Array.from({ length: e - back[e]! }, (_, k) => back[e]! + k));
  return lines;
};

const placeBlock = (spec: BlockSpec, size: number, box: Rect, top: number): PlacedBlock | null => {
  const { face } = spec;
  const words = parseWords(spec.text).map((w) => ({ w, width: w.runs.reduce((s, r) => s + measure(face, size, r.text, r.italic), 0) }));
  if (words.length === 0) return { beat: spec.beat, words: [], size, lines: 0, rect: { x: box.x, y: top, w: 0, h: 0 } };
  const space = measure(face, size, ' ', false);
  const indent = (spec.indent ?? 0) * size;
  // Spanish dialogue: the opening dash hangs, and the rest of the speech aligns after it
  const dash = (spec.align ?? 'left') === 'left' && /^—/.test(words[0]!.w.text) ? measure(face, size, '—', false) + size * 0.02 : 0;
  const lines = breakLines(words, space, box.w - indent - dash, spec.maxLines ?? 6, dash);
  if (!lines) return null;
  const leading = (spec.leading ?? 1.12) * size;
  const ascent = size * 0.78;
  const placed: PlacedWord[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  lines.forEach((line, li) => {
    const width = line.reduce((s, i, k) => s + words[i]!.width + (k ? space : 0), 0);
    let x = box.x + indent + (li > 0 ? dash : 0);
    if (spec.align === 'center') x = box.x + (box.w - width) / 2;
    if (spec.align === 'right') x = box.x + box.w - width;
    // hanging punctuation: opening marks sit outside the optical margin
    const first = words[line[0]!]!.w.text;
    if (spec.hang !== false && (spec.align ?? 'left') === 'left' && HANGING.test(first) && !/^—/.test(first)) {
      // ...but never outside the 6 % side margin of the feed
      x = Math.max(66, x - measure(face, size, first[0]!, words[line[0]!]!.w.runs[0]!.italic) * 0.92);
    }
    const y = top + ascent + li * leading;
    for (const i of line) {
      const { w, width: ww } = words[i]!;
      let rx = x;
      const runs = w.runs.map((r) => {
        const rw = measure(face, size, r.text, r.italic);
        const pr = { ...r, x: rx, w: rw };
        rx += rw;
        return pr;
      });
      placed.push({ beat: spec.beat, index: i, line: li, runs, text: w.text, strike: w.strike, x, y, w: ww, size, face });
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x + ww);
      x += ww + space;
    }
  });
  const h = ascent + (lines.length - 1) * leading + size * 0.24;
  return { beat: spec.beat, words: placed, size, lines: lines.length, rect: { x: minX, y: top, w: maxX - minX, h } };
};

/**
 * Sets a column of blocks as large as the box allows, keeping their relative sizes.
 * Returns the placed words plus the size chosen (so sets can react to it).
 */
export const setStack = (
  specs: BlockSpec[],
  box: Rect,
  opts: { min: number; max: number; valign?: 'top' | 'middle' | 'bottom' },
): PlacedBlock[] => {
  const attempt = (base: number): PlacedBlock[] | null => {
    let y = box.y;
    const out: PlacedBlock[] = [];
    for (const [i, s] of specs.entries()) {
      const size = base * s.scale;
      if (i > 0) y += (s.before ?? 0.6) * size;
      const b = placeBlock(s, size, box, y);
      if (!b) return null;
      out.push(b);
      y += b.rect.h;
    }
    return y - box.y <= box.h ? out : null;
  };
  let lo = opts.min;
  let hi = opts.max;
  let best = attempt(lo);
  if (!best) {
    // Too long even at the minimum: shrink further rather than overflow; QA will flag the size.
    for (let s = lo * 0.94; s > lo * 0.45 && !best; s *= 0.94) best = attempt(s);
    if (!best) throw new Error(`text does not fit its box: "${specs.map((s) => s.text).join(' / ').slice(0, 90)}"`);
  } else {
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      const a = attempt(mid);
      if (a) {
        best = a;
        lo = mid;
      } else hi = mid;
    }
  }
  const last = best[best.length - 1]!;
  const used = last.rect.y + last.rect.h - box.y;
  const dy = opts.valign === 'middle' ? (box.h - used) / 2 : opts.valign === 'bottom' ? box.h - used : 0;
  if (dy) for (const b of best) shift(b, 0, dy);
  return best;
};

export const shift = (b: PlacedBlock, dx: number, dy: number): PlacedBlock => {
  b.rect.x += dx;
  b.rect.y += dy;
  for (const w of b.words) {
    w.x += dx;
    w.y += dy;
    for (const r of w.runs) r.x += dx;
  }
  return b;
};

/**
 * In QA renders only one line is drawn, so that legibility is judged for the line being read
 * and not for whatever else is still on the set. null = draw everything.
 */
let qaBeat: number | null = null;
export const isolateBeat = (beat: number | null): void => {
  qaBeat = beat;
};
export const isShown = (beat: number): boolean => qaBeat === null || qaBeat === beat;

/**
 * Paints words with their reveal state packed into colour channels, so a shader can decide
 * how each word arrives: red = 1, green = progress, blue = flag, alpha = coverage.
 */
export const paintWords = (
  ctx: CanvasRenderingContext2D,
  blocks: readonly PlacedBlock[],
  progress: (w: PlacedWord) => number,
  opts: { wipe?: boolean; flag?: (w: PlacedWord) => number; strikeProgress?: (w: PlacedWord) => number } = {},
): void => {
  for (const b of blocks) {
    if (!isShown(b.beat)) continue;
    for (const w of b.words) {
      const p = progress(w);
      if (p <= 0.001) continue;
      const g = opts.wipe ? 255 : Math.round(Math.min(1, p) * 255);
      ctx.save();
      if (opts.wipe && p < 1) {
        ctx.beginPath();
        ctx.rect(w.x - w.size * 0.2, w.y - w.size * 1.1, (w.w + w.size * 0.4) * p, w.size * 1.6);
        ctx.clip();
      }
      ctx.fillStyle = `rgb(255,${g},${Math.round((opts.flag?.(w) ?? 0) * 255)})`;
      for (const r of w.runs) {
        applyFace(ctx, w.face, w.size, r.italic);
        ctx.fillText(r.text, r.x, w.y);
        if (r.strike) {
          const sp = opts.strikeProgress?.(w) ?? p;
          if (sp > 0) {
            ctx.lineWidth = w.size * 0.055;
            ctx.lineCap = 'round';
            ctx.strokeStyle = ctx.fillStyle;
            ctx.beginPath();
            const y = w.y - w.size * 0.24;
            ctx.moveTo(r.x - w.size * 0.06, y + w.size * 0.03);
            ctx.lineTo(r.x - w.size * 0.06 + (r.w + w.size * 0.12) * Math.min(1, sp), y - w.size * 0.04 * sp);
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    }
  }
};
