import { TAU, type Rng } from '../core/math.ts';
import { eachChannel, peak, scale, SR, type Stereo } from './dsp.ts';

/** Tools of the props department: noise, envelopes and struck objects. */

export type Clip = Float32Array | Stereo;
export const buf = (s: number): Float32Array => new Float32Array(Math.max(1, Math.ceil(s * SR)));
export const white = (r: Rng, s: number): Float32Array => {
  const x = buf(s);
  for (let i = 0; i < x.length; i++) x[i] = r() * 2 - 1;
  return x;
};
export const env = (x: Float32Array, f: (t: number) => number): Float32Array => {
  for (let i = 0; i < x.length; i++) x[i]! *= f(i / SR);
  return x;
};
export const add = (a: Float32Array, b: Float32Array, at = 0, g = 1): Float32Array => {
  const o = Math.round(at * SR);
  for (let i = 0; i < b.length && i + o < a.length; i++) if (i + o >= 0) a[i + o]! += b[i]! * g;
  return a;
};
export const norm = (x: Float32Array, to = 0.9): Float32Array => {
  let p = 0;
  for (const v of x) p = Math.max(p, Math.abs(v));
  if (p > 0) for (let i = 0; i < x.length; i++) x[i]! *= to / p;
  return x;
};
/** A struck object: a handful of modes, each [frequency, level, decay in seconds]. */
export const modes = (r: Rng, list: readonly (readonly [number, number, number])[], s: number, spread = 0.03): Float32Array => {
  const x = buf(s);
  for (const [f0, a, d] of list) {
    const f = f0 * (1 + r.range(-spread, spread));
    const ph = r() * TAU;
    for (let i = 0; i < x.length; i++) {
      const t = i / SR;
      x[i]! += Math.sin(TAU * f * t + ph) * a * Math.exp(-t / d);
    }
  }
  return x;
};
export const burst = (r: Rng, s: number, decay: number): Float32Array => env(white(r, s), (t) => Math.exp(-t / decay));

/** Continuous beds are built longer and folded, so a looping reel has no seam. */
export const bed = (dur: number, make: (s: number, ch: number) => Float32Array): Stereo => {
  const tail = 1.2;
  const s: Stereo = { l: make(dur + tail, 0), r: make(dur + tail, 1) };
  const n = Math.round(dur * SR);
  const k = Math.round(tail * SR);
  eachChannel(s, (x) => {
    for (let i = 0; i < k; i++) {
      const u = i / k;
      x[i] = x[i]! * Math.sqrt(u) + x[n + i]! * Math.sqrt(1 - u);
    }
  });
  return { l: s.l.slice(0, n), r: s.r.slice(0, n) };
};
export const drift = (r: Rng, dur: number, cycles: number, depth: number) => {
  const p = [r() * TAU, r() * TAU];
  return (t: number) => 1 + depth * (0.6 * Math.sin((TAU * cycles * t) / dur + p[0]!) + 0.4 * Math.sin((TAU * (cycles * 2 + 1) * t) / dur + p[1]!));
};

export const norm2 = (s: Stereo, to = 0.9): Stereo => scale(s, to / (peak(s) || 1));
export const env2 = (s: Stereo, f: (t: number) => number): Stereo => eachChannel(s, (x) => void env(x, f));
