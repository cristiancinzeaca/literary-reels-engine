import elegant from './hands/elegant.json';
import print from './hands/print.json';
import quick from './hands/quick.json';
import school from './hands/school.json';
import { rng } from './math.ts';
import { parseWords } from './markup.ts';

/**
 * Handwriting as a sequence of pen strokes. The fonts have no outlines, only the path of the nib,
 * so letters are drawn in the order a hand draws them and the same plan gives the scratch of the pen.
 */
export const HANDS = ['school', 'elegant', 'quick', 'print'] as const;
export type Hand = (typeof HANDS)[number];
type Glyph = [number, number[][]];
type HandFont = { glyphs: Record<string, Glyph>; x: number };
const FONTS: Record<Hand, HandFont> = {
  school: { glyphs: school.glyphs as unknown as Record<string, Glyph>, x: 284 },
  elegant: { glyphs: elegant.glyphs as unknown as Record<string, Glyph>, x: 365 },
  quick: { glyphs: quick.glyphs as unknown as Record<string, Glyph>, x: 457 },
  print: { glyphs: print.glyphs as unknown as Record<string, Glyph>, x: 469 },
};
export const canWrite = (c: string): boolean => c === ' ' || c in FONTS.school.glyphs;

export type PenStroke = { t0: number; t1: number; pts: number[]; strike: boolean; line: number };
export type PenWord = { text: string; x: number; y: number; w: number; line: number; t0: number; t1: number; struck: boolean };
export type PenPlan = { strokes: PenStroke[]; words: PenWord[]; duration: number; lines: number; width: number; size: number };

export type PenOptions = { hand: Hand; size: number; width: number; leading?: number; speed?: number; seed?: number; align?: 'left' | 'center'; steady?: number };

const advance = (f: HandFont, c: string): number => (f.glyphs[c] ?? f.glyphs[' '] ?? [320, []])[0];
export const penWidth = (text: string, hand: Hand, size: number): number => [...text].reduce((s, c) => s + advance(FONTS[hand], c), 0) * (size / 1000);

/** x/y in design pixels with the first baseline at y = 0. */
export const writeOut = (text: string, o: PenOptions): PenPlan => {
  const f = FONTS[o.hand];
  const k = o.size / 1000;
  const r = rng((o.seed ?? 1) * 131 + 7);
  const wobble = 1 - (o.steady ?? 0);
  const space = advance(f, ' ') * k * 0.92;
  const words = parseWords(text).map((w) => ({ ...w, width: penWidth(w.text, o.hand, o.size) }));
  // greedy lines, honouring "|"
  const lines: (typeof words)[] = [];
  let x = 0;
  for (const w of words) {
    if (!lines.length || w.breakBefore || (x > 0 && x + space + w.width > o.width)) {
      lines.push([]);
      x = 0;
    }
    x += (x ? space : 0) + w.width;
    lines[lines.length - 1]!.push(w);
  }
  const leading = (o.leading ?? 1.12) * o.size;
  const v = o.size * 12.5 * (o.speed ?? 1);
  const strokes: PenStroke[] = [];
  const out: PenWord[] = [];
  let t = 0;
  let px = 0;
  let py = 0;
  let widest = 0;
  lines.forEach((line, li) => {
    const total = line.reduce((s, w, i) => s + w.width + (i ? space : 0), 0);
    widest = Math.max(widest, total);
    let cx = o.align === 'center' ? (o.width - total) / 2 : 0;
    const slope = r.range(-0.006, 0.004) * wobble;
    const base = li * leading;
    let struckFrom = -1;
    line.forEach((w, wi) => {
      const wx = cx;
      const start = t;
      for (const ch of w.text) {
        const g = f.glyphs[ch];
        if (g) {
          const dy = r.gauss() * o.size * 0.007 * wobble;
          const sc = 1 + r.gauss() * 0.012 * wobble;
          for (const s of g[1]) {
            const pts: number[] = [];
            let len = 0;
            for (let i = 0; i < s.length; i += 2) {
              const X = cx + s[i]! * k * sc;
              const Y = base + dy - s[i + 1]! * k * sc + (cx + s[i]! * k) * slope;
              if (i) len += Math.hypot(X - pts[pts.length - 2]!, Y - pts[pts.length - 1]!);
              pts.push(X, Y);
            }
            const lift = strokes.length ? Math.hypot(pts[0]! - px, pts[1]! - py) : 0;
            // short hops are part of the gesture; long ones cost time
            t += lift < o.size * 0.06 ? lift / v : 0.012 + lift / (v * 2.6);
            const d = (len / v) * r.range(0.86, 1.16) + 0.006;
            strokes.push({ t0: t, t1: t + d, pts, strike: false, line: li });
            t += d;
            px = pts[pts.length - 2]!;
            py = pts[pts.length - 1]!;
          }
          if (/[,;:]/.test(ch)) t += 0.1;
          if (/[.!?…]/.test(ch)) t += 0.14;
        }
        cx += advance(f, ch) * k;
      }
      out.push({ text: w.text, x: wx, y: base, w: cx - wx, line: li, t0: start, t1: t, struck: w.strike });
      if (w.strike && struckFrom < 0) struckFrom = wx;
      const next = line[wi + 1];
      if (w.strike && (!next || !next.strike)) {
        t += 0.42; // the hesitation is the story
        const y = base - f.x * k * 0.52;
        const n = 22;
        const x0 = struckFrom - o.size * 0.05;
        const x1 = cx + o.size * 0.04;
        const pts: number[] = [];
        for (let i = 0; i <= n; i++) pts.push(x0 + ((x1 - x0) * i) / n, y + Math.sin(i * 0.9 + li) * o.size * 0.012 - (i / n) * o.size * 0.035);
        const d = 0.16 + (x1 - x0) / (v * 1.5);
        strokes.push({ t0: t, t1: t + d, pts, strike: true, line: li });
        t += d + 0.14;
        out[out.length - 1]!.t1 = t;
        struckFrom = -1;
        px = x1;
        py = y;
      }
      cx += space;
    });
    if (li < lines.length - 1) t += 0.1;
  });
  return { strokes, words: out, duration: t, lines: lines.length, width: widest, size: o.size };
};

/** Largest size at which the text fits the box. */
export const fitPen = (text: string, o: Omit<PenOptions, 'size'> & { min: number; max: number; height: number }): PenPlan => {
  let best: PenPlan | null = null;
  for (let s = o.max; s >= o.min * 0.7; s *= 0.95) {
    const p = writeOut(text, { ...o, size: s });
    best = p;
    if (p.width <= o.width && (p.lines - 1) * (o.leading ?? 1.12) * s + s * 0.9 <= o.height) break;
  }
  return best!;
};

/** Traces the ink laid down until time t. Thick on the way down, thin on the way up, like a nib. */
export const drawPen = (
  ctx: CanvasRenderingContext2D,
  p: PenPlan,
  t: number,
  o: { x: number; y: number; weight: number; nib?: number; color?: (s: PenStroke) => string },
): void => {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const nib = o.nib ?? 0.45;
  for (const s of p.strokes) {
    if (t <= s.t0) break;
    const n = s.pts.length / 2 - 1;
    const upTo = t >= s.t1 ? n : ((t - s.t0) / (s.t1 - s.t0)) * n;
    if (o.color) ctx.strokeStyle = o.color(s);
    const w0 = o.weight * (s.strike ? 1.25 : 1);
    for (let i = 0; i < upTo; i++) {
      const f = Math.min(1, upTo - i);
      const x0 = s.pts[i * 2]!, y0 = s.pts[i * 2 + 1]!;
      const x1 = x0 + (s.pts[i * 2 + 2]! - x0) * f, y1 = y0 + (s.pts[i * 2 + 3]! - y0) * f;
      const l = Math.hypot(x1 - x0, y1 - y0) || 1;
      const down = (y1 - y0) / l;
      const ends = Math.min(1, 0.62 + 0.38 * Math.min(i + 1, n - i) / 3);
      ctx.lineWidth = Math.max(0.6, w0 * (1 - nib * 0.5 + nib * 0.75 * down) * ends);
      ctx.beginPath();
      ctx.moveTo(o.x + x0, o.y + y0);
      ctx.lineTo(o.x + x1, o.y + y1);
      ctx.stroke();
    }
  }
};

/** Where the nib is at time t, for a pen that follows the writing. */
export const nibAt = (p: PenPlan, t: number): { x: number; y: number; down: boolean } => {
  let last = { x: 0, y: 0 };
  for (const s of p.strokes) {
    if (t < s.t0) {
      const x = s.pts[0]!, y = s.pts[1]!;
      const u = Math.min(1, Math.max(0, 1 - (s.t0 - t) / 0.1));
      return { x: last.x + (x - last.x) * u, y: last.y + (y - last.y) * u, down: false };
    }
    if (t <= s.t1) {
      const n = s.pts.length / 2 - 1;
      const q = ((t - s.t0) / (s.t1 - s.t0)) * n;
      const i = Math.min(n - 1, Math.floor(q));
      const f = q - i;
      return { x: s.pts[i * 2]! + (s.pts[i * 2 + 2]! - s.pts[i * 2]!) * f, y: s.pts[i * 2 + 1]! + (s.pts[i * 2 + 3]! - s.pts[i * 2 + 1]!) * f, down: true };
    }
    last = { x: s.pts[s.pts.length - 2]!, y: s.pts[s.pts.length - 1]! };
  }
  return { ...last, down: false };
};
