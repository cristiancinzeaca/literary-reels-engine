import { rng, smoothstep, TAU, type Rng } from '../core/math.ts';
import type { Cue } from '../core/templates.ts';
import { biquad, eachChannel, place, SR, stereo, type Stereo } from './dsp.ts';
import { add, bed, buf, burst, drift, env, modes, norm, norm2, white, type Clip } from './props.ts';
import { reverb, type Space } from './reverb.ts';

/** The second props cupboard: telephones, doors, tableware, tills. All of it is synthesised, none of it is sampled. */

const inRoom = (x: Float32Array, space: Space = 'room', wet = 0.3): Stereo => {
  norm(x);
  return norm2(reverb({ l: x, r: x.slice() }, space, wet, 1));
};
const saw = (f: number, t: number): number => 2 * (f * t - Math.floor(f * t + 0.5));

/** One bell of an old telephone, struck. */
const gong = (r: Rng, f: number): Float32Array =>
  modes(r, [[f, 1, 0.42], [f * 2.41, 0.62, 0.26], [f * 3.9, 0.42, 0.16], [f * 5.6, 0.2, 0.09], [f * 7.3, 0.12, 0.05]], 0.7, 0.001);

/** Dry friction: a surface that sticks and slips. */
const friction = (r: Rng, s: number, f0: number, f1: number, bands: readonly (readonly [number, number, number])[]): Float32Array => {
  const src = buf(s);
  let ph = 0;
  let jit = 1;
  for (let i = 0; i < src.length; i++) {
    const u = i / src.length;
    ph += ((f0 + (f1 - f0) * u) * jit) / SR;
    if (ph >= 1) {
      ph -= 1;
      jit = r.range(0.72, 1.32);
      src[i] = r.range(0.5, 1);
    }
    src[i]! += (r() * 2 - 1) * 0.045;
  }
  const out = buf(s);
  for (const [f, q, g] of bands) add(out, biquad(src.slice(), 'bp', f, q), 0, g);
  return out;
};

const VOWELS = [[730, 1090, 2440], [530, 1840, 2480], [390, 1990, 2550], [570, 840, 2410], [440, 1020, 2240]] as const;
/** People talking in the next room: syllables without words. */
const murmur = (seed: number, d: number, people: number): Stereo => {
  const s = stereo(d);
  for (let p = 0; p < people; p++) {
    const r = rng(seed + p * 97);
    const base = r() < 0.5 ? r.range(96, 138) : r.range(172, 236);
    const pan = r.range(-0.8, 0.8);
    const level = r.range(0.35, 1);
    let t = r.range(0, 1.5);
    while (t < d) {
      const phrase = r.int(3, 11);
      const tune = r.range(0.9, 1.12);
      for (let k = 0; k < phrase && t < d; k++) {
        const len = r.range(0.09, 0.21);
        const f = base * tune * (1.12 - (0.24 * k) / phrase) * r.range(0.95, 1.06);
        const x = buf(len);
        for (let i = 0; i < x.length; i++) x[i] = saw(f, i / SR) * 0.8 + (r() - 0.5) * 0.2;
        const y = buf(len);
        r.pick(VOWELS).forEach((v, j) => add(y, biquad(x.slice(), 'bp', v, 7), 0, [1, 0.55, 0.2][j]!));
        env(y, (q) => Math.pow(Math.sin(Math.PI * Math.min(1, q / len)), 0.7));
        place(s, y, t % d, level * r.range(0.6, 1), pan);
        t += len * r.range(0.86, 1.1) + (r() < 0.16 ? r.range(0.05, 0.16) : 0);
      }
      t += r.range(0.4, 2.6);
    }
  }
  return s;
};

export const STORY_SOUNDS = {
  // ---------------------------------------------------------------- places
  wind: (_c: Cue, d: number) =>
    bed(d, (s, ch) => {
      const r = rng(1201 + ch);
      const x = buf(s);
      ([[190, 0.5, 1, 2], [430, 0.8, 0.6, 3], [820, 1.3, 0.28, 5]] as const).forEach(([f, q, g, c]) => add(x, env(biquad(white(r, s), 'bp', f, q), drift(r, d, c, 0.62)), 0, g));
      const w = biquad(white(r, s), 'bp', 690, 16);
      add(x, env(w, (t) => Math.pow(Math.max(0, Math.sin((TAU * 3 * t) / d + 0.8 + ch * 0.2)), 3)), 0, 0.6);
      return norm(biquad(x, 'lp', 1900), 0.75);
    }),
  night: (_c: Cue, d: number) => {
    const s = bed(d, (len, ch) => norm(biquad(biquad(white(rng(1301 + ch), len), 'lp', 300, 0.5), 'hp', 42), 0.34));
    // two crickets that have never agreed
    [[4120, 0.71, -0.6, 0.07], [4480, 0.93, 0.7, 0.045]].forEach(([f, gap, pan, g], j) => {
      const r = rng(1311 + j);
      const n = Math.max(1, Math.round(d / gap!));
      for (let k = 0; k < n; k++) {
        const x = buf(0.13);
        for (let p = 0; p < 3; p++) for (let i = 0; i < 0.022 * SR; i++) {
          const u = i / (0.022 * SR);
          x[Math.round(p * 0.036 * SR) + i]! += Math.sin(TAU * f! * (i / SR)) * Math.sin(Math.PI * u) * (0.7 + 0.15 * p);
        }
        if (r() > 0.12) place(s, x, ((k + r.range(-0.06, 0.06) + 0.2) / n) * d, g! * r.range(0.6, 1), pan!);
      }
    });
    return norm2(s, 0.7);
  },
  party: (_c: Cue, d: number) => {
    const s = murmur(1401, d, 9);
    const r = rng(1409);
    for (let k = 0; k < d * 1.5; k++) {
      const f = r.range(2500, 4300);
      place(s, modes(r, [[f, 0.5, 0.05], [f * 1.61, 0.4, 0.035], [f * 2.37, 0.2, 0.02], [420, 0.25, 0.02]], 0.22), r() * Math.max(0.1, d - 0.4), r.range(0.02, 0.09), r.range(-0.8, 0.8));
    }
    const wet = reverb(s, 'room', 0.75, 0.55);
    const n = Math.round(d * SR);
    const out: Stereo = { l: wet.l.slice(0, n), r: wet.r.slice(0, n) };
    eachChannel(out, (x) => void biquad(biquad(x, 'lp', 2600, 0.6), 'hp', 120));
    // people do not stop talking all at once
    eachChannel(out, (x) => void env(x, (t) => smoothstep(0, 0.15, t) * (1 - smoothstep(d - 1.1, d, t))));
    return norm2(out);
  },
  supermarket: (_c: Cue, d: number) => {
    const s = bed(d, (len, ch) => {
      const r = rng(1501 + ch);
      const x = biquad(biquad(white(r, len), 'bp', 360, 0.4), 'lp', 1500);
      for (const [f, a] of [[100, 0.32], [200, 0.16], [300, 0.05]] as const) {
        const q = Math.round(f * d) / d;
        for (let i = 0; i < x.length; i++) x[i]! += Math.sin((TAU * q * i) / SR + ch) * a * 0.5;
      }
      return norm(env(x, drift(r, d, 3, 0.18)), 0.55);
    });
    const far = stereo(d);
    const r = rng(1511);
    for (let k = 0; k < Math.max(1, d / 2.7); k++) place(far, beep(r.range(1820, 2160), 0.075), r() * Math.max(0.1, d - 1), r.range(0.16, 0.4), r.range(-0.9, 0.9));
    const wet = reverb(far, 'hall', 0.9, 0.12);
    for (let i = 0; i < s.l.length; i++) {
      s.l[i]! += wet.l[i]! * 0.5;
      s.r[i]! += wet.r[i]! * 0.5;
    }
    return norm2(s, 0.8);
  },
  'phone-line': (_c: Cue, d: number) =>
    bed(d, (s, ch) => {
      const r = rng(1601); // both ears hear the same earpiece
      void ch;
      const x = biquad(biquad(white(r, s), 'hp', 340), 'lp', 3100);
      for (const [f, a] of [[50, 0.10], [150, 0.22], [250, 0.10], [350, 0.06]] as const) {
        const q = Math.round(f * d) / d;
        for (let i = 0; i < x.length; i++) x[i]! += Math.sin((TAU * q * i) / SR) * a;
      }
      for (let k = 0; k < s * 7; k++) add(x, biquad(burst(r, 0.006, 0.0007), 'bp', 2100, 0.8), r() * s, Math.pow(r(), 3) * 2.4);
      return norm(x, 0.6);
    }),

  // ---------------------------------------------------------------- telephones
  'phone-ring': (c: Cue) => {
    const r = rng(1701);
    const [a, b] = [gong(r, 1046), gong(r, 1204)];
    const long = Math.min(2.4, c.dur ?? 1.45);
    const x = buf(long + 0.9);
    const clapper = 23;
    for (let k = 0; k < long * clapper * 2; k++) {
      const t = k / (clapper * 2) + r.range(-0.0012, 0.0012);
      add(x, k % 2 ? a : b, Math.max(0, t), 0.42 * r.range(0.82, 1.1) * smoothstep(0, 0.05, t + 0.02));
      add(x, biquad(burst(r, 0.004, 0.0008), 'hp', 2600), Math.max(0, t), 0.18);
    }
    biquad(x, 'peak', 2600, 0.8, 3);
    return inRoom(x, 'hall', 0.42);
  },
  'phone-pickup': () => {
    const r = rng(1711);
    const x = buf(0.9);
    add(x, modes(r, [[310, 0.5, 0.012], [1180, 0.6, 0.010], [2650, 0.4, 0.007], [4100, 0.2, 0.004]], 0.08), 0, 0.9);
    add(x, modes(r, [[520, 0.5, 0.010], [1640, 0.5, 0.008], [3300, 0.3, 0.005]], 0.08), 0.085, 0.7);
    add(x, gong(r, 1046), 0.012, 0.055); // the bell remembers
    add(x, env(biquad(white(r, 0.35), 'bp', 1900, 0.7), (t) => 0.10 * Math.sin((Math.PI * t) / 0.35)), 0.1);
    return inRoom(x, 'room', 0.25);
  },
  vibrate: () => {
    const r = rng(1721);
    const x = buf(1.1);
    for (const at of [0, 0.48]) {
      const y = buf(0.36);
      for (let i = 0; i < y.length; i++) {
        const t = i / SR;
        y[i] = (saw(158, t) * 0.5 + Math.sin(TAU * 79 * t) * 0.6) * smoothstep(0, 0.03, t) * (1 - smoothstep(0.3, 0.36, t)) + (r() - 0.5) * 0.05;
      }
      add(x, biquad(y, 'lp', 900), at);
    }
    return norm(x);
  },
  'message-in': () => {
    const r = rng(1731);
    const x = buf(0.7);
    add(x, modes(r, [[784, 1, 0.10], [784 * 3.01, 0.16, 0.03], [784 * 5.4, 0.05, 0.012]], 0.4, 0.0005), 0);
    add(x, modes(r, [[1174.7, 0.8, 0.14], [1174.7 * 3.01, 0.12, 0.03]], 0.5, 0.0005), 0.085, 0.9);
    return inRoom(env(x, (t) => Math.min(1, t / 0.002)), 'close', 0.3);
  },
  'message-out': () => {
    const x = buf(0.22);
    let ph = 0;
    for (let i = 0; i < x.length; i++) {
      const t = i / SR;
      ph += (TAU * (360 + 520 * smoothstep(0, 0.12, t))) / SR;
      x[i] = Math.sin(ph) * smoothstep(0, 0.012, t) * Math.exp(-t / 0.045);
    }
    return inRoom(x, 'close', 0.25);
  },
  tap: (c: Cue) => {
    const r = rng((c.seed ?? 0) * 23 + 1741);
    const x = modes(r, [[190, 0.8, 0.010], [430, 0.4, 0.007], [1750, 0.35, 0.004], [3600, 0.14, 0.002]], 0.06, 0.08);
    return norm(add(x, biquad(burst(r, 0.006, 0.0009), 'bp', 2700, 0.8), 0, 0.3));
  },

  // ---------------------------------------------------------------- pictures and paper
  'slide-change': (c: Cue) => {
    const r = rng((c.seed ?? 0) * 11 + 1801);
    const x = buf(0.85);
    add(x, modes(r, [[240, 0.6, 0.02], [910, 0.5, 0.012], [2300, 0.3, 0.007]], 0.1), 0.0, 0.5);
    const whirr = buf(0.4);
    for (let i = 0; i < whirr.length; i++) whirr[i] = saw(118 + 40 * (i / whirr.length), i / SR) * 0.4 + (r() - 0.5) * 0.7;
    add(x, env(biquad(biquad(whirr, 'bp', 780, 0.7), 'lp', 2600), (t) => Math.sin((Math.PI * t) / 0.4)), 0.02, 0.34);
    // the slide falls into the gate
    add(x, modes(r, [[96, 1, 0.045], [205, 0.8, 0.035], [540, 0.5, 0.02], [1350, 0.4, 0.012], [2700, 0.25, 0.007]], 0.25), 0.36, 1);
    add(x, biquad(burst(r, 0.04, 0.005), 'bp', 2300, 0.7), 0.36, 0.7);
    add(x, modes(r, [[330, 0.5, 0.015], [1500, 0.4, 0.008]], 0.08), 0.43, 0.45);
    return inRoom(x, 'room', 0.22);
  },
  shutter: () => {
    const r = rng(1811);
    const x = buf(0.3);
    add(x, biquad(burst(r, 0.03, 0.0035), 'bp', 2500, 0.7), 0, 1);
    add(x, modes(r, [[260, 0.6, 0.014], [1250, 0.4, 0.008]], 0.1), 0, 0.7);
    add(x, biquad(burst(r, 0.03, 0.003), 'bp', 3300, 0.8), 0.062, 0.8);
    return inRoom(x, 'close', 0.2);
  },
  pen: (c: Cue, d: number) => {
    const r = rng((c.seed ?? 0) * 41 + 1821);
    const x = biquad(biquad(biquad(white(r, d), 'hp', 1500), 'peak', 3600, 1.1, 8), 'lp', 7600);
    const rate = r.range(5.4, 7.2);
    let g = 0.6;
    for (let i = 0; i < x.length; i++) {
      if (i % 64 === 0) g = 0.4 + 0.6 * r();
      x[i]! *= g;
    }
    // down-strokes press, up-strokes hardly touch
    return norm(env(x, (t) => (0.28 + 0.72 * Math.pow(Math.abs(Math.sin(Math.PI * rate * t + r.range(0, 0.01))), 1.3)) * smoothstep(0, 0.015, t) * (1 - smoothstep(d - 0.03, d, t))));
  },
  'paper-tear': () => {
    const r = rng(1831);
    const d = 0.42;
    const x = white(r, d);
    let hold = 0;
    let g = 0;
    for (let i = 0; i < x.length; i++) {
      if (hold-- <= 0) {
        hold = Math.floor(SR * r.range(0.0004, 0.0022));
        g = Math.pow(r(), 1.2);
      }
      x[i]! *= g;
    }
    const lo = env(biquad(x.slice(), 'bp', 1500, 0.6), (t) => 1 - t / d);
    const hi = env(biquad(x, 'bp', 4200, 0.7), (t) => 0.3 + t / d);
    return norm(env(add(lo, hi), (t) => smoothstep(0, 0.02, t) * (1 - smoothstep(d - 0.05, d, t))));
  },

  // ---------------------------------------------------------------- shop
  'scanner-beep': () => inRoom(beep(2010, 0.09), 'room', 0.22),
  'receipt-print': (c: Cue, d: number) => {
    const r = rng((c.seed ?? 0) * 7 + 1901);
    const x = buf(d);
    const step = 9; // the same nine jerks as the paper
    for (let i = 0; i < x.length; i++) {
      const t = i / SR;
      const u = ((t / d) * step) % 1;
      const run = smoothstep(0.08, 0.2, u) * (1 - smoothstep(0.7, 0.86, u));
      x[i] = (saw(292, t) * 0.5 + saw(584.6, t) * 0.25 + (r() - 0.5) * 0.7) * run;
    }
    const y = add(biquad(x.slice(), 'bp', 1150, 0.9), biquad(x, 'bp', 3100, 0.8), 0, 0.9);
    return norm(env(y, (t) => smoothstep(0, 0.01, t) * (1 - smoothstep(d - 0.02, d, t))));
  },
  'service-bell': () => {
    const r = rng(1911);
    const x = modes(r, [[2093, 1, 0.9], [2101, 0.5, 0.8], [4310, 0.5, 0.42], [6890, 0.28, 0.2], [9700, 0.12, 0.09]], 2.6, 0.0008);
    env(x, (t) => Math.min(1, t / 0.0008));
    add(x, biquad(burst(r, 0.01, 0.0016), 'bp', 1700, 0.8), 0, 0.5);
    return inRoom(x, 'hall', 0.4);
  },

  // ---------------------------------------------------------------- doors and furniture
  doorbell: () => {
    const r = rng(2001);
    const bar = (f: number) => env(modes(r, [[f, 1, 0.75], [f * 2.756, 0.32, 0.2], [f * 5.404, 0.14, 0.08], [f * 0.5, 0.18, 0.5]], 2.2, 0.0008), (t) => Math.min(1, t / 0.0015));
    const x = buf(3.1);
    add(x, bar(659.3), 0);
    add(x, bar(523.3), 0.62, 0.95);
    for (const t of [0, 0.62]) add(x, biquad(burst(r, 0.02, 0.003), 'bp', 900, 0.7), t, 0.35);
    return inRoom(x, 'room', 0.5);
  },
  knock: () => {
    const r = rng(2011);
    const x = buf(1);
    [0, 0.19, 0.37].forEach((t, i) => {
      const y = modes(r, [[118, 1, 0.05], [236, 0.8, 0.036], [470, 0.4, 0.022], [980, 0.2, 0.012]], 0.2, 0.05);
      add(y, biquad(burst(r, 0.02, 0.003), 'bp', 1800, 0.7), 0, 0.4);
      add(x, norm(y), t, [0.8, 1, 0.92][i]!);
    });
    return inRoom(x, 'room', 0.4);
  },
  'door-open': () => {
    const r = rng(2021);
    const x = buf(1.3);
    add(x, modes(r, [[420, 0.5, 0.014], [1300, 0.6, 0.010], [2900, 0.4, 0.006]], 0.1), 0, 0.8);
    add(x, modes(r, [[170, 0.8, 0.03], [640, 0.4, 0.014]], 0.14), 0.09, 0.7);
    const creak = friction(r, 0.85, 34, 78, [[520, 7, 1], [980, 9, 0.8], [1730, 9, 0.45]]);
    add(x, env(norm(creak), (t) => Math.pow(Math.sin((Math.PI * t) / 0.85), 1.4)), 0.2, 0.55);
    return inRoom(x, 'room', 0.35);
  },
  'door-close': () => {
    const r = rng(2031);
    const x = buf(0.7);
    add(x, env(biquad(white(r, 0.2), 'lp', 300), (t) => t / 0.2), 0, 0.12);
    const thud = modes(r, [[58, 1, 0.09], [97, 0.9, 0.07], [168, 0.6, 0.045], [390, 0.3, 0.02]], 0.45);
    add(thud, biquad(burst(r, 0.06, 0.009), 'lp', 1300), 0, 0.9);
    add(x, norm(thud), 0.14, 1);
    add(x, modes(r, [[1500, 0.5, 0.008], [2800, 0.4, 0.005]], 0.06), 0.165, 0.4);
    return inRoom(x, 'hall', 0.34);
  },
  'chair-scrape': (c: Cue) => {
    const r = rng((c.seed ?? 0) * 19 + 2041);
    const d = 0.62;
    const x = friction(r, d, 62, 88, [[240, 2.4, 1], [610, 4, 0.7], [1260, 5, 0.4], [2300, 3, 0.16]]);
    add(x, biquad(biquad(white(r, d), 'bp', 420, 0.6), 'lp', 1600), 0, 0.12);
    env(x, (t) => smoothstep(0, 0.05, t) * (1 - smoothstep(d - 0.12, d, t)) * (0.7 + 0.3 * Math.sin(t * 17)));
    const y = buf(d + 0.3);
    add(y, norm(x));
    add(y, modes(r, [[88, 1, 0.05], [190, 0.6, 0.03], [450, 0.3, 0.016]], 0.2), d - 0.06, 0.7);
    return inRoom(y, 'room', 0.4);
  },
  drawer: () => {
    const r = rng(2051);
    const x = buf(0.9);
    const roll = biquad(biquad(white(r, 0.4), 'bp', 820, 0.8), 'lp', 3200);
    for (let i = 0; i < roll.length; i++) roll[i]! *= 0.6 + 0.4 * Math.sin(TAU * 41 * (i / SR));
    add(x, env(roll, (t) => 0.3 + (0.7 * t) / 0.4), 0, 0.5);
    add(x, modes(r, [[132, 1, 0.06], [305, 0.8, 0.05], [742, 0.6, 0.045], [1490, 0.4, 0.03], [2870, 0.25, 0.018]], 0.4), 0.39, 0.95);
    return inRoom(x, 'room', 0.3);
  },
  stairs: (c: Cue) => {
    const r = rng((c.seed ?? 0) * 13 + 2061);
    const x = buf(0.45);
    add(x, modes(r, [[82, 1, 0.06], [146, 0.8, 0.045], [310, 0.35, 0.02], [700, 0.12, 0.01]], 0.3, 0.08), 0, 1);
    add(x, env(biquad(white(r, 0.1), 'bp', 900, 0.5), (t) => Math.exp(-t / 0.02)), 0, 0.2);
    if (r() < 0.55) add(x, env(norm(friction(r, 0.16, 90, 140, [[760, 8, 1], [1420, 8, 0.5]])), (t) => Math.sin((Math.PI * t) / 0.16)), 0.06, 0.10);
    return inRoom(x, 'room', 0.35);
  },
  'washing-machine': (_c: Cue, d: number) => {
    const make = (ch: number) => {
      const r = rng(2071 + ch);
      const x = biquad(white(r, d), 'lp', 260, 0.6);
      const spin = 6.4;
      for (let i = 0; i < x.length; i++) {
        const t = i / SR;
        const wob = 0.55 + 0.45 * Math.sin(TAU * spin * t);
        x[i] = x[i]! * 0.7 * wob + (Math.sin(TAU * 51 * t) * 0.5 + Math.sin(TAU * 102 * t + 0.4) * 0.22) * (0.7 + 0.3 * wob);
      }
      for (let k = 0; k < d * spin; k++) add(x, modes(r, [[210, 0.6, 0.02], [530, 0.4, 0.012], [1380, 0.2, 0.007]], 0.08), k / spin + r.range(0, 0.012), r.range(0.2, 0.55));
      return x;
    };
    const s: Stereo = { l: make(0), r: make(1) };
    eachChannel(s, (x) => void env(x, (t) => smoothstep(0, 0.35, t) * (1 - smoothstep(d - 0.35, d, t))));
    return norm2(s);
  },

  // ---------------------------------------------------------------- table
  plate: (c: Cue) => {
    const r = rng((c.seed ?? 0) * 31 + 2101);
    const f = r.range(1250, 1650);
    const x = modes(r, [[f, 0.7, 0.05], [f * 1.94, 0.5, 0.036], [f * 3.05, 0.3, 0.022], [f * 4.4, 0.14, 0.012], [165, 0.8, 0.03], [90, 0.5, 0.035]], 0.35, 0.02);
    add(x, biquad(burst(r, 0.01, 0.0014), 'bp', 3000, 0.7), 0, 0.3);
    add(x, modes(r, [[f * 1.01, 0.4, 0.03], [f * 1.96, 0.2, 0.02]], 0.12), 0.045, 0.35);
    return inRoom(x, 'room', 0.3);
  },
  cutlery: (c: Cue) => {
    const r = rng((c.seed ?? 0) * 37 + 2111);
    const x = buf(0.6);
    for (const [t, g] of [[0, 1], [0.05, 0.5], [0.11, 0.25]] as const) {
      const f = r.range(2700, 3500);
      add(x, modes(r, [[f, 0.8, 0.09], [f * 1.53, 0.6, 0.06], [f * 2.31, 0.35, 0.04]], 0.4), t, g);
    }
    return inRoom(x, 'room', 0.3);
  },
  'glass-clink': () => {
    const r = rng(2121);
    const x = modes(r, [[2230, 0.8, 0.34], [2262, 0.5, 0.3], [4980, 0.4, 0.14], [8300, 0.18, 0.05]], 1.1, 0.002);
    return inRoom(env(x, (t) => Math.min(1, t / 0.0007)), 'room', 0.32);
  },

  // ---------------------------------------------------------------- accents
  'low-hit': () => {
    const r = rng(2201);
    const x = buf(2.4);
    let ph = 0;
    for (let i = 0; i < x.length; i++) {
      const t = i / SR;
      ph += (TAU * (39 + 27 * Math.exp(-t / 0.09))) / SR;
      x[i] = Math.sin(ph) * Math.exp(-t / 0.55) * smoothstep(0, 0.004, t);
    }
    add(x, biquad(burst(r, 0.25, 0.04), 'lp', 420), 0, 0.8);
    return inRoom(x, 'hall', 0.3);
  },
  'breath-in': () => {
    const r = rng(2211);
    const d = 0.62;
    const x = add(biquad(white(r, d), 'bp', 1500, 1.1), biquad(white(r, d), 'bp', 3300, 1.6), 0, 0.6);
    return norm(env(x, (t) => Math.pow(t / d, 1.5) * (1 - smoothstep(d - 0.08, d, t))));
  },
} satisfies Record<string, (c: Cue, d: number) => Clip>;

function beep(f: number, s: number): Float32Array {
  const x = buf(s + 0.02);
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    x[i] = (Math.sin(TAU * f * t) + 0.16 * Math.sin(TAU * f * 3 * t)) * smoothstep(0, 0.002, t) * (1 - smoothstep(s - 0.004, s, t));
  }
  return norm(x);
}
