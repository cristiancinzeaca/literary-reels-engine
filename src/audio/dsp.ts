import { TAU } from '../core/math.ts';

/** Offline stereo buffers at 48 kHz. Everything in the sound department is synthesised here, so there is nothing to license. */
export const SR = 48000;

export type Stereo = { l: Float32Array; r: Float32Array };

export const stereo = (seconds: number): Stereo => {
  const n = Math.ceil(seconds * SR);
  return { l: new Float32Array(n), r: new Float32Array(n) };
};

export const db = (d: number): number => Math.pow(10, d / 20);

/** Adds a mono or stereo clip at time `at` with constant-power panning (-1 left, 1 right). */
export const place = (bus: Stereo, clip: Float32Array | Stereo, at: number, gain = 1, pan = 0): void => {
  const start = Math.round(at * SR);
  const a = ((pan + 1) * Math.PI) / 4;
  const gl = Math.cos(a) * Math.SQRT2 * gain;
  const gr = Math.sin(a) * Math.SQRT2 * gain;
  const L = clip instanceof Float32Array ? clip : clip.l;
  const R = clip instanceof Float32Array ? clip : clip.r;
  const n = L.length;
  for (let i = 0; i < n; i++) {
    const k = start + i;
    if (k < 0) continue;
    if (k >= bus.l.length) break;
    bus.l[k]! += L[i]! * gl;
    bus.r[k]! += R[i]! * gr;
  }
};

export type FilterKind = 'lp' | 'hp' | 'bp' | 'peak' | 'loshelf' | 'hishelf';

/** RBJ biquad, applied in place. */
export const biquad = (x: Float32Array, kind: FilterKind, f: number, q = 0.707, gainDb = 0): Float32Array => {
  const w = (TAU * Math.min(f, SR * 0.49)) / SR;
  const c = Math.cos(w);
  const s = Math.sin(w);
  const al = s / (2 * q);
  const A = Math.pow(10, gainDb / 40);
  let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
  if (kind === 'lp') [b0, b1, b2, a0, a1, a2] = [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al];
  else if (kind === 'hp') [b0, b1, b2, a0, a1, a2] = [(1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al];
  else if (kind === 'bp') [b0, b1, b2, a0, a1, a2] = [al, 0, -al, 1 + al, -2 * c, 1 - al];
  else if (kind === 'peak') [b0, b1, b2, a0, a1, a2] = [1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A];
  else {
    const sq = 2 * Math.sqrt(A) * al;
    const g = kind === 'loshelf' ? 1 : -1;
    b0 = A * (A + 1 - g * (A - 1) * c + sq);
    b1 = 2 * g * A * (A - 1 - g * (A + 1) * c);
    b2 = A * (A + 1 - g * (A - 1) * c - sq);
    a0 = A + 1 + g * (A - 1) * c + sq;
    a1 = -2 * g * (A - 1 + g * (A + 1) * c);
    a2 = A + 1 + g * (A - 1) * c - sq;
  }
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i]!;
    const y = (b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = v;
    y2 = y1;
    y1 = y;
    x[i] = y;
  }
  return x;
};

export const eachChannel = (b: Stereo, fn: (x: Float32Array, ch: number) => void): Stereo => {
  fn(b.l, 0);
  fn(b.r, 1);
  return b;
};

/** In-place radix-2 FFT. */
export const fft = (re: Float64Array, im: Float64Array, inverse = false): void => {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len;
    const half = len >> 1;
    const cw = new Float64Array(half);
    const sw = new Float64Array(half);
    for (let k = 0; k < half; k++) {
      cw[k] = Math.cos(ang * k);
      sw[k] = Math.sin(ang * k);
    }
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const a = i + k;
        const b = a + half;
        const tr = re[b]! * cw[k]! - im[b]! * sw[k]!;
        const ti = re[b]! * sw[k]! + im[b]! * cw[k]!;
        re[b] = re[a]! - tr;
        im[b] = im[a]! - ti;
        re[a]! += tr;
        im[a]! += ti;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) {
    re[i]! /= n;
    im[i]! /= n;
  }
};

/** Two real signals convolved with two real impulse responses in a single complex pass each. */
export const convolve = (x: Float32Array, h: Float32Array): Float32Array => {
  let n = 1;
  while (n < x.length + h.length) n <<= 1;
  const ar = new Float64Array(n);
  const ai = new Float64Array(n);
  ar.set(x);
  ai.set(h);
  fft(ar, ai);
  const yr = new Float64Array(n);
  const yi = new Float64Array(n);
  // X = (F(k)+F*(-k))/2, H = (F(k)-F*(-k))/2i  ->  Y = X·H = (F(k)² − F*(−k)²)/4i
  for (let k = 0; k < n; k++) {
    const m = (n - k) % n;
    const pr = ar[k]!, pi = ai[k]!, qr = ar[m]!, qi = -ai[m]!;
    const sr = pr * pr - pi * pi - (qr * qr - qi * qi);
    const si = 2 * pr * pi - 2 * qr * qi;
    yr[k] = si / 4;
    yi[k] = -sr / 4;
  }
  fft(yr, yi, true);
  const out = new Float32Array(x.length + h.length);
  for (let i = 0; i < out.length; i++) out[i] = yr[i]!;
  return out;
};

export const peak = (b: Stereo): number => {
  let p = 0;
  for (let i = 0; i < b.l.length; i++) p = Math.max(p, Math.abs(b.l[i]!), Math.abs(b.r[i]!));
  return p;
};

export const rms = (b: Stereo, from = 0, to = b.l.length): number => {
  let s = 0;
  const a = Math.max(0, Math.floor(from));
  const z = Math.min(b.l.length, Math.floor(to));
  for (let i = a; i < z; i++) s += b.l[i]! * b.l[i]! + b.r[i]! * b.r[i]!;
  return Math.sqrt(s / Math.max(1, 2 * (z - a)));
};

export const scale = (b: Stereo, g: number): Stereo => {
  for (let i = 0; i < b.l.length; i++) {
    b.l[i]! *= g;
    b.r[i]! *= g;
  }
  return b;
};

/** Gentle tape-like saturation. */
export const warm = (b: Stereo, drive = 1.4): Stereo => {
  const n = Math.tanh(drive);
  return eachChannel(b, (x) => {
    for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i]! * drive) / n;
  });
};

/** Wow and flutter: the whole bus read back at a slightly unsteady speed. */
export const tape = (b: Stereo, depthMs: number, hz: number, phase = 0): Stereo => {
  const d = (depthMs / 1000) * SR;
  return eachChannel(b, (x) => {
    const src = x.slice();
    for (let i = 0; i < x.length; i++) {
      const t = i / SR;
      const p = i - d * (1 + 0.7 * Math.sin(TAU * hz * t + phase) + 0.3 * Math.sin(TAU * hz * 6.3 * t + phase * 2));
      const k = Math.floor(p);
      if (k < 0 || k + 1 >= src.length) {
        x[i] = 0;
        continue;
      }
      const f = p - k;
      x[i] = src[k]! * (1 - f) + src[k + 1]! * f;
    }
  });
};

/** Whatever rings past the loop point is folded back to the beginning, so the join is inaudible. */
export const wrap = (b: Stereo, seconds: number): Stereo => {
  const n = Math.round(seconds * SR);
  const out = { l: b.l.slice(0, n), r: b.r.slice(0, n) };
  for (let i = n; i < b.l.length; i++) {
    out.l[(i - n) % n]! += b.l[i]!;
    out.r[(i - n) % n]! += b.r[i]!;
  }
  return out;
};

export const fadeEdges = (b: Stereo, inS: number, outS: number): Stereo =>
  eachChannel(b, (x) => {
    const a = Math.round(inS * SR);
    const z = Math.round(outS * SR);
    for (let i = 0; i < a && i < x.length; i++) x[i]! *= 0.5 - 0.5 * Math.cos((Math.PI * i) / a);
    for (let i = 0; i < z && i < x.length; i++) x[x.length - 1 - i]! *= 0.5 - 0.5 * Math.cos((Math.PI * i) / z);
  });
