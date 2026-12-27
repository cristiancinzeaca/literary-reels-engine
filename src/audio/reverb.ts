import { rng } from '../core/math.ts';
import { biquad, convolve, SR, type Stereo } from './dsp.ts';

export type Space = 'close' | 'room' | 'hall' | 'cathedral';

const SPACES: Record<Space, { len: number; decay: [number, number, number]; pre: number; early: number; lp: number }> = {
  // decay: seconds to -60 dB for lows, mids, highs
  close: { len: 0.35, decay: [0.24, 0.2, 0.12], pre: 0.004, early: 0.9, lp: 7000 },
  room: { len: 0.95, decay: [0.8, 0.66, 0.38], pre: 0.008, early: 0.7, lp: 6500 },
  hall: { len: 3.4, decay: [3.2, 2.5, 1.2], pre: 0.022, early: 0.42, lp: 5600 },
  cathedral: { len: 5.6, decay: [5.6, 4.4, 1.7], pre: 0.046, early: 0.22, lp: 4200 },
};

const cache = new Map<string, Stereo>();

/** Synthetic impulse response: early reflections plus noise that loses its highs first, as air and stone do. */
export const impulse = (space: Space, seed = 1): Stereo => {
  const key = `${space}:${seed}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const p = SPACES[space];
  const n = Math.ceil(p.len * SR);
  const make = (ch: number): Float32Array => {
    const r = rng(seed * 101 + ch * 37 + space.length * 7);
    const bands = p.decay.map((d, b) => {
      const x = new Float32Array(n);
      const pre = Math.round(p.pre * SR);
      for (let i = pre; i < n; i++) {
        const t = (i - pre) / SR;
        const build = Math.min(1, t / (0.012 + p.pre));
        x[i] = (r() * 2 - 1) * Math.pow(10, (-3 * t) / d) * build;
      }
      if (b === 0) biquad(x, 'lp', 320);
      else if (b === 1) biquad(biquad(x, 'hp', 320), 'lp', 2600);
      else biquad(biquad(x, 'hp', 2600), 'lp', p.lp);
      return x;
    });
    const out = new Float32Array(n);
    const g = [1.5, 1, 0.62];
    for (let i = 0; i < n; i++) out[i] = bands[0]![i]! * g[0]! + bands[1]![i]! * g[1]! + bands[2]![i]! * g[2]!;
    for (let k = 0; k < 9; k++) {
      const at = Math.round((p.pre * 0.6 + r.range(0.004, 0.018 + p.pre * 1.6) * (1 + k * 0.35)) * SR);
      if (at < n) out[at]! += (r() < 0.5 ? -1 : 1) * p.early * Math.pow(0.8, k) * 1.6;
    }
    let e = 0;
    for (const v of out) e += v * v;
    const s = 1 / Math.sqrt(e);
    for (let i = 0; i < n; i++) out[i]! *= s;
    return out;
  };
  const ir = { l: make(0), r: make(1) };
  cache.set(key, ir);
  return ir;
};

/** Returns dry + wet, extended by the length of the tail. */
export const reverb = (b: Stereo, space: Space, wet: number, dry = 1, hp = 140): Stereo => {
  const ir = impulse(space);
  const send = (x: Float32Array) => biquad(x.slice(), 'hp', hp);
  const L = convolve(send(b.l), ir.l);
  const R = convolve(send(b.r), ir.r);
  const out = { l: new Float32Array(L.length), r: new Float32Array(R.length) };
  // a little of each side leaks into the other, as in a real room
  for (let i = 0; i < L.length; i++) {
    const wl = L[i]! * 0.86 + R[i]! * 0.14;
    const wr = R[i]! * 0.86 + L[i]! * 0.14;
    out.l[i] = (b.l[i] ?? 0) * dry + wl * wet;
    out.r[i] = (b.r[i] ?? 0) * dry + wr * wet;
  }
  return out;
};
