import { rng, smoothstep, TAU } from '../core/math.ts';
import { biquad, SR, stereo, type Stereo } from './dsp.ts';

export const hz = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);

export type Instrument = 'felt' | 'upright' | 'strings' | 'glass' | 'celesta' | 'pizz' | 'bass' | 'drone';

/**
 * Struck strings by additive synthesis: stretched partials, two or three strings a hair out of
 * tune, a fast and a slow decay, felt that swallows the highs, and the wood of the hammer.
 */
const piano = (midi: number, dur: number, vel: number, seed: number, honky: boolean): Stereo => {
  const r = rng(seed * 31 + midi);
  const f0 = hz(midi);
  const ring = Math.min(7, 1.2 + 5.4 * Math.pow(2, (52 - midi) / 24));
  const hold = Math.max(0.12, dur);
  const total = Math.min(hold + (honky ? 0.28 : 0.55), ring + 0.4);
  const out = stereo(total);
  const B = 0.00022 * Math.pow(2, (midi - 48) / 19);
  const strings = midi < 40 ? 1 : midi < 52 ? 2 : 3;
  const cents = honky ? 11 : 0.75;
  const bright = honky ? 3100 + 1700 * vel : 760 + 900 * vel + Math.max(0, midi - 60) * 22;
  const N = Math.min(26, Math.floor(9500 / f0));
  const rel = hold * SR;
  const relN = (honky ? 0.09 : 0.24) * SR;
  for (let s = 0; s < strings; s++) {
    const det = Math.pow(2, ((s - (strings - 1) / 2) * cents + r.range(-0.2, 0.2)) / 1200);
    const pan = strings === 1 ? 0 : (s / (strings - 1) - 0.5) * 0.5;
    const gl = Math.SQRT1_2 * (1 - pan);
    const gr = Math.SQRT1_2 * (1 + pan);
    for (let n = 1; n <= N; n++) {
      const f = f0 * det * n * Math.sqrt(1 + B * n * n);
      if (f > 11000) break;
      const amp = (Math.abs(Math.sin(Math.PI * n * 0.118)) + 0.05) / Math.pow(n, 0.72) * Math.exp(-Math.pow(f / bright, honky ? 0.9 : 1.15)) * (n === 1 ? 1.25 : 1);
      if (amp < 0.0006) continue;
      const slow = 6.9 / (ring * (1 / (1 + f * f * 1.1e-7)));
      const fast = slow * 3.4;
      const w = (TAU * f) / SR;
      const ph = r() * TAU;
      // rotating phasor: two multiplies per sample instead of a sine call
      let c = Math.cos(ph), q = Math.sin(ph);
      const cw = Math.cos(w), sw = Math.sin(w);
      let e1 = 0.62 * amp, e2 = 0.38 * amp;
      const d1 = Math.exp(-fast / SR), d2 = Math.exp(-slow / SR);
      const att = (honky ? 0.0016 : 0.0055) * SR;
      for (let i = 0; i < out.l.length; i++) {
        let v = q * (e1 + e2);
        if (i < att) v *= 0.5 - 0.5 * Math.cos((Math.PI * i) / att);
        if (i > rel) v *= Math.exp(-(i - rel) / relN);
        out.l[i]! += v * gl;
        out.r[i]! += v * gr;
        const nc = c * cw - q * sw;
        q = q * cw + c * sw;
        c = nc;
        e1 *= d1;
        e2 *= d2;
      }
    }
  }
  // hammer and key: you hear the hands as much as the strings
  const th = new Float32Array(Math.round(0.09 * SR));
  for (let i = 0; i < th.length; i++) th[i] = (r() * 2 - 1) * Math.exp(-i / (0.013 * SR));
  biquad(biquad(th, 'bp', honky ? 900 : 300 + midi * 3, 0.8), 'lp', honky ? 4200 : 1100);
  const kg = (honky ? 0.05 : 0.16) * (0.4 + vel);
  for (let i = 0; i < th.length; i++) {
    out.l[i]! += th[i]! * kg;
    out.r[i]! += th[i]! * kg;
  }
  const g = vel * (honky ? 0.23 : 0.34);
  for (let i = 0; i < out.l.length; i++) {
    out.l[i]! *= g;
    out.r[i]! *= g;
  }
  return out;
};

/** A small muted section: seven players, each with their own vibrato, bow noise and opinion about the pitch. */
const strings = (midi: number, dur: number, vel: number, seed: number): Stereo => {
  const r = rng(seed * 17 + midi * 3);
  const rel = 1.5;
  const total = dur + rel;
  const out = stereo(total);
  const f0 = hz(midi);
  const n = out.l.length;
  const att = Math.min(1.5, dur * 0.45) * (1.15 - vel * 0.5);
  for (let p = 0; p < 7; p++) {
    const det = Math.pow(2, r.range(-7, 7) / 1200);
    const vf = r.range(4.6, 5.9), vd = r.range(0.0022, 0.0042), vp = r() * TAU, von = r.range(0.4, 1.1);
    const lf = r.range(0.11, 0.33), lp = r() * TAU;
    const pan = (p / 6 - 0.5) * 1.1;
    const gl = Math.cos(((pan + 1) * Math.PI) / 4), gr = Math.sin(((pan + 1) * Math.PI) / 4);
    let ph = r();
    let y1 = 0, y2 = 0;
    const late = r.range(0, 0.09) * SR;
    for (let i = 0; i < n; i++) {
      if (i < late) continue;
      const t = i / SR;
      const vib = 1 + vd * Math.sin(TAU * vf * t + vp) * smoothstep(von, von + 1, t);
      const dt = (f0 * det * vib) / SR;
      ph += dt;
      if (ph >= 1) ph -= 1;
      // band-limited saw
      let v = 2 * ph - 1;
      if (ph < dt) {
        const x = ph / dt;
        v -= x + x - x * x - 1;
      } else if (ph > 1 - dt) {
        const x = (ph - 1) / dt;
        v -= x * x + x + x + 1;
      }
      const env = smoothstep(0, att, t) * (t > dur ? Math.exp(-(t - dur) * 2.6) : 1) * (0.86 + 0.14 * Math.sin(TAU * lf * t + lp));
      // two one-pole filters: con sordino
      const k = 1 - Math.exp((-TAU * (430 + 560 * vel * env + f0 * 0.9)) / SR);
      y1 += k * (v - y1);
      y2 += k * (y1 - y2);
      const s = y2 * env;
      out.l[i]! += s * gl;
      out.r[i]! += s * gr;
    }
  }
  const g = vel * 0.105;
  for (const x of [out.l, out.r]) {
    biquad(x, 'hp', Math.max(60, f0 * 0.7), 0.7);
    biquad(x, 'peak', 480, 0.9, 1.8);
    biquad(x, 'peak', 2600, 0.8, -2.5);
    for (let i = 0; i < n; i++) x[i]! *= g;
  }
  return out;
};

/** The rim of a wine glass. */
const glass = (midi: number, dur: number, vel: number, seed: number): Stereo => {
  const r = rng(seed * 13 + midi);
  const out = stereo(dur + 2.2);
  const f0 = hz(midi);
  const parts = [[1, 1], [2.0, 0.22], [2.76, 0.055], [4.1, 0.02]] as const;
  for (const [m, a] of parts) for (let s = 0; s < 2; s++) {
    const f = f0 * m * Math.pow(2, (s ? 2.2 : -2.2) / 1200);
    const bf = r.range(0.23, 0.7), bp = r() * TAU, ph = r() * TAU;
    const x = s ? out.r : out.l;
    const y = s ? out.l : out.r;
    for (let i = 0; i < x.length; i++) {
      const t = i / SR;
      const env = smoothstep(0, Math.min(1.8, dur * 0.6), t) * (t > dur ? Math.exp(-(t - dur) * 1.9) : 1) * (0.72 + 0.28 * Math.sin(TAU * bf * t + bp));
      const v = Math.sin(TAU * f * t + ph) * env * a * vel * 0.13;
      x[i]! += v;
      y[i]! += v * 0.35;
    }
  }
  return out;
};

/** Small steel bars: celesta, toy piano, the music box in the next room. */
const celesta = (midi: number, _dur: number, vel: number, seed: number): Stereo => {
  const r = rng(seed * 7 + midi);
  const out = stereo(2.4);
  const f0 = hz(midi);
  const parts = [[1, 1, 1.5], [2.0, 0.16, 0.8], [2.756, 0.20, 0.42], [5.404, 0.07, 0.16], [8.93, 0.025, 0.06]] as const;
  for (const [m, a, d] of parts) {
    const f = f0 * m * (1 + r.range(-0.0006, 0.0006));
    if (f > 14000) continue;
    const ph = r() * TAU;
    for (let i = 0; i < out.l.length; i++) {
      const t = i / SR;
      const v = Math.sin(TAU * f * t + ph) * a * Math.exp((-4.6 * t) / d) * Math.min(1, t / 0.0012);
      out.l[i]! += v;
      out.r[i]! += v;
    }
  }
  const g = vel * 0.17;
  for (let i = 0; i < out.l.length; i++) {
    out.l[i]! *= g;
    out.r[i]! *= g;
  }
  return out;
};

/** Plucked gut (Karplus-Strong with a warm pick and body resonances). */
const pluck = (midi: number, _dur: number, vel: number, seed: number, bass: boolean): Stereo => {
  const r = rng(seed * 11 + midi);
  const f0 = hz(midi);
  const total = bass ? 1.9 : 0.9;
  const n = Math.round(total * SR);
  const period = SR / f0;
  const N = Math.floor(period - 0.5);
  const frac = period - 0.5 - N;
  const line = new Float32Array(N + 2);
  const ex = new Float32Array(N + 2);
  for (let i = 0; i < ex.length; i++) ex[i] = r() * 2 - 1;
  biquad(ex, 'lp', bass ? 900 + 700 * vel : 1700 + 1900 * vel, 0.6);
  line.set(ex);
  const x = new Float32Array(n);
  const damp = Math.pow(10, -3 / (f0 * (bass ? 1.5 : 0.55)));
  let idx = 0;
  let prev = 0;
  let ap = 0;
  let apx = 0;
  const g = (1 - frac) / (1 + frac);
  for (let i = 0; i < n; i++) {
    const v = line[idx]!;
    const lp = 0.5 * (v + prev) * damp;
    prev = v;
    const y = g * lp + apx - g * ap;
    apx = lp;
    ap = y;
    line[idx] = y;
    idx = (idx + 1) % (N + 1);
    x[i] = v;
  }
  biquad(x, 'peak', bass ? 110 : 290, 1.1, 5);
  biquad(x, 'peak', bass ? 240 : 560, 1.4, 3);
  biquad(x, 'lp', bass ? 1500 : 4200, 0.7);
  biquad(x, 'hp', bass ? 38 : 110, 0.7);
  const out = stereo(total);
  let p = 0;
  for (let i = 0; i < Math.min(n, SR * 0.2); i++) p = Math.max(p, Math.abs(x[i]!));
  const k = (vel * (bass ? 0.34 : 0.27)) / (p || 1);
  for (let i = 0; i < n; i++) {
    const v = x[i]! * k * Math.min(1, i / 40) * Math.min(1, (n - i) / 2000);
    out.l[i] = v;
    out.r[i] = v;
  }
  return out;
};

/** Something large, far below. */
const drone = (midi: number, dur: number, vel: number, seed: number): Stereo => {
  const r = rng(seed * 5 + midi);
  const out = stereo(dur + 2.5);
  const f0 = hz(midi);
  for (const [m, a] of [[1, 1], [2, 0.45], [3, 0.2], [4, 0.10], [5, 0.05]] as const) for (let s = 0; s < 2; s++) {
    const f = f0 * m * Math.pow(2, r.range(-3.5, 3.5) / 1200);
    const lf = r.range(0.05, 0.19), lp = r() * TAU, ph = r() * TAU;
    const x = s ? out.r : out.l;
    for (let i = 0; i < x.length; i++) {
      const t = i / SR;
      const env = smoothstep(0, Math.min(2.4, dur * 0.4), t) * (t > dur ? Math.exp(-(t - dur) * 1.5) : 1) * (0.68 + 0.32 * Math.sin(TAU * lf * t + lp));
      x[i]! += Math.sin(TAU * f * t + ph) * a * env * vel * 0.16;
    }
  }
  return out;
};

const cache = new Map<string, Stereo>();

export const note = (inst: Instrument, midi: number, dur: number, vel: number, seed = 1): Stereo => {
  const d = Math.round(dur * 50) / 50;
  const v = Math.round(vel * 40) / 40;
  const key = `${inst}:${midi}:${d}:${v}:${seed % 5}`;
  let n = cache.get(key);
  if (!n) {
    const s = seed % 5;
    n =
      inst === 'felt' ? piano(midi, d, v, s, false)
      : inst === 'upright' ? piano(midi, d, v, s, true)
      : inst === 'strings' ? strings(midi, d, v, s)
      : inst === 'glass' ? glass(midi, d, v, s)
      : inst === 'celesta' ? celesta(midi, d, v, s)
      : inst === 'pizz' ? pluck(midi, d, v, s, false)
      : inst === 'bass' ? pluck(midi, d, v, s, true)
      : drone(midi, d, v, s);
    // no clip may end on a step
    const f = Math.min(n.l.length, Math.round(0.07 * SR));
    for (const x of [n.l, n.r]) for (let i = 0; i < f; i++) x[x.length - 1 - i]! *= i / f;
    cache.set(key, n);
  }
  return n;
};
