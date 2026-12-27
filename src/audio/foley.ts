import { rng, smoothstep, TAU } from '../core/math.ts';
import { FOLEY_IDS, type Cue, type FoleyId } from '../core/templates.ts';
import type { Timeline } from '../core/timeline.ts';
import { biquad, db, eachChannel, place, SR, stereo, wrap, type Stereo } from './dsp.ts';
import { STORY_SOUNDS } from './foley-stories.ts';
import { add, bed, buf, burst, drift, env, env2, modes, norm, norm2, white, type Clip } from './props.ts';
import { reverb } from './reverb.ts';

/** Props department: every noise in the films, synthesised from filtered noise and struck resonances. */

const typeKey = (seed: number, heavy: number): Float32Array => {
  const r = rng(seed * 53 + 7);
  const x = buf(0.16);
  // lever, slug on the platen, rebound
  add(x, biquad(burst(r, 0.02, 0.002), 'hp', 2400), 0, 0.22);
  const hit = burst(r, 0.05, 0.0042);
  biquad(hit, 'peak', 2100 + r.range(-250, 250), 1.2, 9);
  biquad(hit, 'peak', 4300 + r.range(-400, 400), 1.6, 5);
  biquad(hit, 'lp', 7800);
  add(x, hit, 0.011, 0.8 * heavy);
  add(x, modes(r, [[196, 0.7, 0.026], [410, 0.36, 0.018], [1240, 0.2, 0.013], [2380, 0.16, 0.010], [3720, 0.09, 0.008]], 0.13), 0.011, 0.62 * heavy);
  add(x, biquad(burst(r, 0.03, 0.004), 'bp', 3000, 0.8), r.range(0.045, 0.06), 0.16);
  add(x, modes(r, [[720, 0.3, 0.012], [1660, 0.2, 0.009]], 0.05), r.range(0.05, 0.066), 0.16);
  return norm(x);
};

const SOUNDS: Record<FoleyId, (c: Cue, dur: number) => Clip> = {
  'room-tone': (_c, d) =>
    bed(d, (s, ch) => {
      const r = rng(11 + ch);
      return norm(biquad(biquad(biquad(white(r, s), 'lp', 420, 0.5), 'lp', 900, 0.5), 'hp', 45), 0.5);
    }),

  'village-bell': () => {
    const r = rng(5);
    const f = 311;
    const x = modes(r, [[f * 0.5, 0.5, 3.4], [f, 0.55, 2.2], [f * 1.19, 0.62, 1.9], [f * 1.5, 0.2, 1.3], [f * 2.0, 0.85, 1.25], [f * 2.52, 0.24, 0.8], [f * 3.01, 0.26, 0.6], [f * 4.17, 0.16, 0.35]], 4.8, 0.002);
    env(x, (t) => Math.min(1, t / 0.004));
    biquad(x, 'lp', 1500, 0.6);
    return norm2(reverb({ l: x, r: x.slice() }, 'hall', 0.9, 0.5));
  },

  'wood-knock': (c) => {
    const r = rng((c.seed ?? 1) * 19);
    const x = modes(r, [[148, 0.8, 0.045], [292, 0.7, 0.034], [610, 0.34, 0.022], [1130, 0.22, 0.014], [2240, 0.1, 0.008]], 0.22, 0.06);
    add(x, biquad(burst(r, 0.02, 0.0025), 'bp', 2600, 0.7), 0, 0.5);
    return norm2(reverb({ l: norm(x), r: x.slice() }, 'room', 0.35, 1));
  },

  'match-strike': () => {
    const r = rng(77);
    const x = buf(1.5);
    // sulphur on sandpaper: noise chopped into grains that speed up
    const sc = white(r, 0.2);
    let hold = 0;
    let g = 0;
    for (let i = 0; i < sc.length; i++) {
      if (hold-- <= 0) {
        hold = Math.floor(SR * r.range(0.0006, 0.0028));
        g = Math.pow(r(), 1.4);
      }
      sc[i]! *= g * smoothstep(0, 0.02, i / SR) * (1 - smoothstep(0.15, 0.2, i / SR));
    }
    biquad(biquad(sc, 'hp', 1900), 'peak', 4200, 0.8, 6);
    add(x, sc, 0, 0.75);
    // it catches
    const fl = env(white(r, 1.3), (t) => smoothstep(0, 0.035, t) * (0.9 * Math.exp(-t / 0.13) + 0.28 * Math.exp(-t / 0.4)));
    biquad(biquad(fl, 'lp', 5200, 0.6), 'hp', 260);
    add(x, fl, 0.11, 0.95);
    add(x, env(biquad(white(r, 0.5), 'lp', 170, 0.9), (t) => smoothstep(0, 0.03, t) * Math.exp(-t / 0.1)), 0.12, 3.4);
    for (let k = 0; k < 22; k++) add(x, biquad(burst(r, 0.008, 0.0009), 'hp', 2200), 0.14 + Math.pow(r(), 1.7) * 1.1, r.range(0.1, 0.42));
    return norm2(reverb({ l: norm(x), r: x.slice() }, 'room', 0.3, 1));
  },

  flame: (_c, d) => {
    const s: Stereo = { l: buf(d), r: buf(d) };
    eachChannel(s, (x, ch) => {
      const r = rng(301 + ch);
      const n = biquad(biquad(white(r, d), 'lp', 760, 0.6), 'hp', 90);
      let g = 0.5;
      let to = 0.5;
      for (let i = 0; i < x.length; i++) {
        if (i % 2400 === 0) to = r.range(0.25, 1);
        g += (to - g) * 0.0009;
        x[i] = n[i]! * g;
      }
      for (let k = 0; k < d * 2.2; k++) add(x, biquad(burst(r, 0.01, 0.0011), 'bp', r.range(1800, 5200), 0.9), r() * d, r.range(0.05, 0.3));
    });
    return norm2(env2(s, (t) => smoothstep(0, 0.4, t) * (1 - smoothstep(d - 0.12, d, t))));
  },

  puff: () => {
    const r = rng(41);
    const x = env(white(r, 0.42), (t) => smoothstep(0, 0.03, t) * Math.exp(-Math.max(0, t - 0.05) / 0.075));
    biquad(biquad(x, 'bp', 900, 0.5), 'lp', 3600);
    const y = buf(1.3);
    add(y, norm(x), 0);
    add(y, env(biquad(white(r, 1), 'hp', 4200), (t) => Math.exp(-t / 0.2)), 0.11, 0.05);
    return norm2(reverb({ l: y, r: y.slice() }, 'room', 0.25, 1));
  },

  'type-key': (c) => typeKey(c.seed ?? 0, 1),
  'type-x': (c) => typeKey((c.seed ?? 0) + 40, 1.45),
  'type-space': (c) => {
    const r = rng((c.seed ?? 0) * 31 + 3);
    const x = modes(r, [[128, 0.9, 0.034], [262, 0.5, 0.024], [540, 0.25, 0.014], [1500, 0.1, 0.007]], 0.14);
    add(x, biquad(burst(r, 0.015, 0.002), 'bp', 2300, 0.9), 0.022, 0.4);
    return norm(x);
  },
  'type-return': () => {
    const r = rng(97);
    const x = buf(0.62);
    // the lever turns the platen, then the carriage runs home over its rack
    for (let k = 0; k < 3; k++) add(x, modes(r, [[880, 0.5, 0.010], [2100, 0.4, 0.007], [3600, 0.2, 0.005]], 0.05), k * 0.028, 0.5);
    for (let k = 0; k < 30; k++) {
      const u = k / 29;
      add(x, biquad(burst(r, 0.006, 0.0011), 'bp', 3100 + 500 * u, 1.1), 0.09 + 0.24 * (0.5 - 0.5 * Math.cos(Math.PI * u)), 0.30 * Math.sin(Math.PI * Math.min(0.96, u + 0.08)));
    }
    add(x, env(biquad(white(r, 0.3), 'bp', 1500, 0.6), (t) => Math.sin((Math.PI * Math.min(t, 0.27)) / 0.27)), 0.08, 0.20);
    add(x, modes(r, [[112, 1, 0.05], [235, 0.6, 0.035], [760, 0.3, 0.018], [1900, 0.16, 0.010]], 0.2), 0.345, 0.95);
    return norm(x);
  },
  'type-bell': () => {
    const r = rng(8);
    return norm(env(modes(r, [[2637, 1, 0.42], [2651, 0.5, 0.38], [5530, 0.32, 0.16], [8620, 0.1, 0.07]], 1.3, 0.001), (t) => Math.min(1, t / 0.001)));
  },

  rain: (_c, d) =>
    bed(d, (s, ch) => {
      const r = rng(601 + ch);
      const x = biquad(biquad(white(r, s), 'hp', 700, 0.6), 'lp', 5200, 0.5);
      for (let i = 0; i < x.length; i++) x[i]! *= 0.17;
      const low = biquad(white(r, s), 'lp', 260, 0.6);
      add(x, low, 0, 0.55);
      for (let k = 0; k < s * 42; k++) add(x, env(biquad(burst(r, 0.02, 0.0018), 'bp', r.range(1300, 4600), 2.2), () => 1), r() * s, Math.pow(r(), 3) * 1.5 + 0.05);
      return norm(x, 0.8);
    }),
  'glass-squeak': (c, d) => {
    const r = rng((c.seed ?? 0) * 71 + 9);
    const x = white(r, d);
    biquad(biquad(x, 'bp', 1450 + r.range(-200, 250), 3.2), 'peak', 2500, 2, 5);
    const rate = r.range(2.6, 3.4);
    return norm(env(x, (t) => Math.pow(Math.abs(Math.sin(Math.PI * rate * t)), 0.8) * (0.7 + 0.3 * Math.sin(t * 19)) * smoothstep(0, 0.06, t) * (1 - smoothstep(d - 0.16, d, t))));
  },
  'car-pass': (_c, d) => {
    const r = rng(17);
    const make = (sh: number) => {
      const x = biquad(biquad(white(r, d), 'lp', 620, 0.7), 'hp', 70);
      const hiss = biquad(biquad(white(r, d), 'hp', 1500), 'lp', 5200);
      add(x, hiss, 0, 0.30);
      return env(x, (t) => Math.exp(-Math.pow((t - d * (0.5 + sh)) / (d * 0.17), 2)));
    };
    return norm2({ l: make(-0.06), r: make(0.06) });
  },

  sea: (_c, d) =>
    bed(d, (s, ch) => {
      const r = rng(811 + ch);
      const x = buf(s);
      const waves = Math.max(2, Math.round(d / 5.2));
      for (let w = 0; w < 2; w++) {
        const lo = biquad(biquad(white(r, s), 'lp', w ? 900 : 380, 0.5), 'hp', 55);
        const ph = r.range(0, 0.35) + w * 0.42 + ch * 0.05;
        for (let i = 0; i < x.length; i++) {
          const u = (((i / SR / d) * waves + ph) % 1 + 1) % 1;
          const e = Math.pow(u < 0.38 ? smoothstep(0, 0.38, u) : 1 - smoothstep(0.38, 1, u), 1.5);
          x[i]! += lo[i]! * (0.22 + 0.9 * e) * (w ? 0.42 : 1);
        }
      }
      const foam = biquad(biquad(white(r, s), 'hp', 2300), 'lp', 8000, 0.5);
      const ph = r.range(0.1, 0.25);
      for (let i = 0; i < x.length; i++) {
        const u = (((i / SR / d) * waves + ph) % 1 + 1) % 1;
        x[i]! += foam[i]! * 0.11 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, u * 1.4))), 3);
      }
      return norm(x, 0.8);
    }),
  beam: (_c, d) => {
    const r = rng(23);
    const make = (sh: number) => {
      const n = biquad(biquad(white(r, d), 'bp', 330, 0.7), 'lp', 900);
      env(n, (t) => Math.exp(-Math.pow((t - d * (0.42 + sh)) / (d * 0.16), 2)));
      const low = buf(d);
      for (let i = 0; i < low.length; i++) low[i] = Math.sin(TAU * 52 * (i / SR)) * Math.exp(-Math.pow((i / SR - d * 0.42) / (d * 0.2), 2)) * 0.28;
      return add(norm(n, 0.8), low);
    };
    return norm2({ l: make(-0.09), r: make(0.09) });
  },
  city: (_c, d) =>
    bed(d, (s, ch) => {
      const r = rng(907 + ch);
      const m = drift(r, d, 2, 0.45);
      return norm(env(biquad(biquad(white(r, s), 'lp', 330, 0.5), 'hp', 48), m), 0.7);
    }),
  'neon-buzz': (_c, d) =>
    bed(d, (s, ch) => {
      const r = rng(31 + ch);
      const x = buf(s);
      const f = Math.round(100 * d) / d;
      for (let h = 1; h < 26; h++) {
        const a = (h % 2 ? 0.7 : 1) / Math.pow(h, 0.75);
        const ph = r() * TAU;
        for (let i = 0; i < x.length; i++) x[i]! += Math.sin((TAU * f * h * i) / SR + ph) * a;
      }
      biquad(biquad(x, 'hp', 180), 'peak', 1900, 0.8, 5);
      return norm(env(x, drift(r, d, 5, 0.2)), 0.6);
    }),
  'neon-strike': (c) => {
    const r = rng((c.seed ?? 0) * 13 + 5);
    const x = buf(0.7);
    let t = 0;
    for (let k = 0; k < 4; k++) {
      add(x, modes(r, [[1500, 0.4, 0.006], [3300, 0.3, 0.004], [6100, 0.16, 0.003]], 0.03), t, 0.75);
      const len = r.range(0.03, 0.1);
      const z = buf(len);
      for (let i = 0; i < z.length; i++) {
        const u = (i / SR) * 100;
        z[i] = (2 * (u - Math.floor(u)) - 1) * (0.7 + 0.3 * r());
      }
      biquad(biquad(z, 'hp', 420), 'lp', 5200);
      add(x, z, t + 0.004, 0.22);
      t += len + r.range(0.02, 0.09);
    }
    return norm(x);
  },
  'switch-off': () => {
    const r = rng(61);
    const x = modes(r, [[92, 1, 0.07], [178, 0.7, 0.05], [420, 0.3, 0.03], [1400, 0.2, 0.012], [3100, 0.14, 0.007]], 0.35);
    add(x, biquad(burst(r, 0.02, 0.003), 'hp', 1800), 0, 0.5);
    return norm2(reverb({ l: norm(x), r: x.slice() }, 'hall', 0.3, 1));
  },

  corridor: (_c, d) =>
    bed(d, (s, ch) => {
      const r = rng(131 + ch);
      const x = biquad(biquad(white(r, s), 'bp', 210, 0.6), 'lp', 700);
      for (let i = 0; i < x.length; i++) x[i]! *= 0.8;
      for (const [f, a] of [[50, 0.5], [100, 0.28], [150, 0.10], [200, 0.07]] as const) {
        const q = Math.round(f * d) / d;
        for (let i = 0; i < x.length; i++) x[i]! += Math.sin((TAU * q * i) / SR + ch * 0.4) * a * 0.4;
      }
      return norm(env(x, drift(r, d, 3, 0.25)), 0.7);
    }),
  footstep: (c) => {
    const r = rng((c.seed ?? 0) * 29 + 2);
    const x = env(biquad(white(r, 0.24), 'lp', 240 + r.range(-40, 60), 0.8), (t) => smoothstep(0, 0.006, t) * Math.exp(-t / 0.045));
    norm(x);
    add(x, env(biquad(white(r, 0.14), 'bp', 1500, 0.5), (t) => smoothstep(0, 0.02, t) * Math.exp(-t / 0.035)), 0.012, 0.12);
    return norm2(reverb({ l: norm(x), r: x.slice() }, 'hall', 0.32, 1));
  },

  'paper-fold': (c) => {
    const r = rng((c.seed ?? 0) * 37 + 21);
    const x = buf(0.75);
    const n = biquad(biquad(white(r, 0.62), 'hp', 900), 'peak', 3000, 0.8, 5);
    let g = 0;
    let hold = 0;
    for (let i = 0; i < n.length; i++) {
      if (hold-- <= 0) {
        hold = Math.floor(SR * r.range(0.001, 0.010));
        g = Math.pow(r(), 2.4);
      }
      const t = i / SR;
      n[i]! *= g * (Math.exp(-Math.pow((t - 0.16) / 0.10, 2)) + 0.7 * Math.exp(-Math.pow((t - 0.44) / 0.09, 2)));
    }
    add(x, n, 0, 1);
    add(x, env(biquad(white(r, 0.12), 'lp', 320), (t) => Math.exp(-t / 0.022)), 0.28, 0.8);
    return norm(x);
  },
  gallery: (_c, d) =>
    bed(d, (s, ch) => {
      const r = rng(211 + ch);
      const x = biquad(biquad(white(r, s), 'bp', 240, 0.5), 'lp', 1100);
      const m = biquad(biquad(white(r, s), 'bp', 620, 1.1), 'lp', 1300);
      env(m, (t) => Math.pow(Math.max(0, Math.sin((TAU * 7 * t) / d + ch) * Math.sin((TAU * 3 * t) / d + 1)), 1.4));
      return norm(add(x, m, 0, 0.7), 0.7);
    }),
  heel: (c) => {
    const r = rng((c.seed ?? 0) * 43 + 6);
    const x = modes(r, [[310, 0.5, 0.020], [980, 0.6, 0.012], [2100, 0.5, 0.008], [3900, 0.2, 0.004]], 0.1);
    return norm2(reverb({ l: norm(x), r: x.slice() }, 'cathedral', 1.0, 0.7));
  },

  projector: (_c, d) =>
    bed(d, (s, ch) => {
      const r = rng(401 + ch);
      const x = biquad(biquad(white(r, s), 'bp', 420, 0.5), 'lp', 2600);
      for (let i = 0; i < x.length; i++) x[i]! *= 0.22;
      const rate = Math.round(18 * d) / d;
      const a = norm(add(modes(r, [[620, 0.7, 0.007], [1480, 0.5, 0.005], [2900, 0.3, 0.003]], 0.03), biquad(burst(r, 0.02, 0.0024), 'bp', 2400, 0.7), 0, 0.8));
      const b = norm(modes(r, [[430, 0.7, 0.008], [1120, 0.4, 0.005]], 0.03));
      for (let k = 0; k < s * rate; k++) {
        add(x, a, k / rate, 0.34 * r.range(0.8, 1.15));
        add(x, b, (k + 0.46) / rate, 0.20 * r.range(0.8, 1.15));
      }
      const f = Math.round(96 * d) / d;
      for (let i = 0; i < x.length; i++) x[i]! += (Math.sin((TAU * f * i) / SR) + 0.4 * Math.sin((TAU * f * 2 * i) / SR)) * 0.05;
      return norm(x, 0.7);
    }),
  splice: (c) => {
    const r = rng((c.seed ?? 0) * 17 + 71);
    const x = modes(r, [[74, 1, 0.05], [150, 0.5, 0.03]], 0.25);
    add(x, biquad(burst(r, 0.05, 0.006), 'bp', 1900, 0.5), 0, 0.8);
    add(x, biquad(burst(r, 0.03, 0.004), 'hp', 2600), 0.055, 0.3);
    return norm(x);
  },

  pencil: (_c, d) => {
    const r = rng(83);
    const x = biquad(biquad(biquad(white(r, d), 'hp', 900), 'peak', 2700, 1.0, 7), 'lp', 7000);
    let g = 0.6;
    for (let i = 0; i < x.length; i++) {
      if (i % 90 === 0) g = 0.45 + 0.55 * Math.pow(r(), 0.7);
      x[i]! *= g;
    }
    // the hand slows on the bends
    return norm(env(x, (t) => smoothstep(0, 0.03, t) * (1 - smoothstep(d - 0.1, d, t)) * (0.55 + 0.45 * Math.abs(Math.sin((t / d) * TAU * 1.1 + 0.6)))));
  },
  'paper-slide': (_c, d) => {
    const r = rng(89);
    const x = biquad(biquad(white(r, d), 'hp', 600), 'lp', 4800, 0.6);
    return norm(env(x, (t) => smoothstep(0, 0.05, t) * Math.pow(1 - t / d, 2.2)));
  },

  train: (_c, d) => {
    const s = bed(d, (len, ch) => {
      const r = rng(501 + ch);
      const x = biquad(biquad(white(r, len), 'lp', 190, 0.6), 'hp', 34);
      add(x, biquad(biquad(white(r, len), 'bp', 900, 0.4), 'lp', 2400), 0, 0.085);
      return norm(env(x, drift(r, d, 4, 0.18)), 0.42);
    });
    const joints = Math.round(d * 1.55); // same count the camera feels
    for (let k = 0; k < joints; k++) {
      const r = rng(k * 7 + 3);
      for (const [o, g] of [[0, 1], [0.118, 0.72]] as const) {
        const x = modes(r, [[62, 1, 0.075], [104, 0.8, 0.05], [230, 0.35, 0.028], [880, 0.09, 0.012], [2150, 0.05, 0.008]], 0.3, 0.03);
        const t = (k / joints) * d + o;
        place(s, x, t % d, 0.27 * g * r.range(0.88, 1.1), 0);
      }
    }
    return norm2(s);
  },
  clock: (_c, d) => {
    const s = stereo(d);
    const n = Math.max(2, Math.round(d * 2));
    for (let k = 0; k < n; k++) {
      const r = rng(k % 2 ? 5 : 6);
      const x = modes(r, k % 2 ? [[1720, 0.7, 0.009], [2900, 0.4, 0.006], [420, 0.2, 0.012]] : [[2060, 0.7, 0.008], [3400, 0.4, 0.005], [510, 0.2, 0.012]], 0.06);
      place(s, norm(x), (k / n) * d + 0.02, k % 2 ? 0.62 : 0.9, -0.25);
    }
    return norm2(reverb(s, 'room', 0.4, 1));
  },

  ...STORY_SOUNDS,
};

export const isOurs = (sound: string): sound is FoleyId => (FOLEY_IDS as readonly string[]).includes(sound);

/** One effect on its own, for the library and for listening. */
export const soundClip = (id: FoleyId, seconds = 1, seed = 0): Stereo => {
  const c = SOUNDS[id]({ sound: id, at: 0, dur: seconds, seed }, seconds);
  return c instanceof Float32Array ? { l: c, r: c.slice() } : c;
};

/** Renders all cues of a reel to one stem of exactly the reel's length. `files` holds the author's own effects, already decoded. */
export const renderFoley = (cues: readonly Cue[], tl: Timeline, files: ReadonlyMap<string, Stereo> = new Map()): Stereo => {
  const bus = stereo(tl.duration + 6);
  const cache = new Map<string, Clip>();
  for (const c of cues) {
    const dur = c.dur ?? 1;
    const key = `${c.sound}:${dur.toFixed(2)}:${c.seed ?? 0}`;
    let clip = cache.get(key);
    if (!clip) {
      if (isOurs(c.sound)) clip = SOUNDS[c.sound](c, dur);
      else {
        const own = files.get(c.sound);
        if (!own) throw new Error(`the sound "${c.sound}" was not loaded`);
        // a file plays to its end unless the scene gives it a length
        clip = c.dur ? env2({ l: own.l.slice(0, Math.round(c.dur * SR)), r: own.r.slice(0, Math.round(c.dur * SR)) }, (t) => 1 - smoothstep(c.dur! - 0.25, c.dur!, t)) : own;
      }
      cache.set(key, clip);
    }
    place(bus, clip, c.at, db(c.db ?? -18), c.pan ?? 0);
  }
  return tl.loop ? wrap(bus, tl.duration) : { l: bus.l.slice(0, Math.round(tl.duration * SR)), r: bus.r.slice(0, Math.round(tl.duration * SR)) };
};
