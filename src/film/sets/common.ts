import { smoothstep } from '../../core/math.ts';
import type { Timeline } from '../../core/timeline.ts';
import { setStack, type BlockSpec, type Face, type PlacedBlock, type PlacedWord, type Rect } from '../type/layout.ts';

/** One "page" per beat: every line gets the whole box to itself and leaves before the next arrives. */
export const pages = (
  tl: Timeline,
  box: Rect,
  opts: {
    face: Face | ((role: 'hook' | 'body' | 'close') => Face);
    min: number;
    max: number;
    align?: 'left' | 'center' | 'right';
    valign?: 'top' | 'middle' | 'bottom';
    leading?: number;
    maxLines?: number;
    scale?: Partial<Record<'hook' | 'body' | 'close', number>>;
  },
): PlacedBlock[] =>
  tl.beats
    .filter((b) => b.text)
    .map((b) => {
      const k = opts.scale?.[b.role] ?? 1;
      const spec: BlockSpec = {
        beat: b.index,
        text: b.text,
        face: typeof opts.face === 'function' ? opts.face(b.role) : opts.face,
        scale: 1,
        align: opts.align ?? 'left',
        leading: opts.leading ?? 1.06,
        maxLines: opts.maxLines ?? 4,
      };
      return setStack([spec], box, { min: opts.min * k, max: opts.max * k, valign: opts.valign ?? 'middle' })[0]!;
    });

/** 1 while a page is on screen. The close stays until the end. */
export const pageAlpha = (tl: Timeline, beat: number, t: number, out = 0.34): number => {
  const b = tl.beats[beat]!;
  if (t < b.start - 0.6) return 0;
  if (beat === tl.beats.length - 1) return 1;
  return 1 - smoothstep(b.until - out - 0.06, b.until - 0.06, t);
};

/** Reveal of one word, 0..1. */
export const wordIn = (tl: Timeline, w: PlacedWord, t: number, dur = 0.4): number => {
  const b = tl.beats[w.beat]!;
  // the hook is already arriving on the first frame
  const at = (b.reveal[w.index] ?? b.start) - (b.index === 0 ? Math.min(b.start, 0.2) + 0.12 : 0);
  return smoothstep(at, at + dur, t);
};

/** Cheap cache key: progress of every visible word, in 1/50 steps. */
export const keyOf = (blocks: readonly PlacedBlock[], f: (w: PlacedWord) => number): string =>
  blocks.flatMap((b) => b.words.map((w) => Math.round(f(w) * 50))).join(',');

export const hexLin = (h: string): [number, number, number] => {
  const n = parseInt(/^#?([0-9a-f]{6})$/i.exec(h)?.[1] ?? '888888', 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.pow(v / 255, 2.2)) as [number, number, number];
};
