/** Small, dependency-free helpers shared by Node (audio, CLI) and the browser (film sets). */

export const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const remap = (x: number, a: number, b: number, c = 0, d = 1): number =>
  lerp(c, d, clamp((x - a) / (b - a || 1e-9)));
export const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a || 1e-9));
  return t * t * (3 - 2 * t);
};
export const easeOut = (t: number, p = 3): number => 1 - Math.pow(1 - clamp(t), p);
export const easeInOut = (t: number): number => {
  const x = clamp(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
export const TAU = Math.PI * 2;

/** 32-bit string hash (FNV-1a). */
export const hashString = (s: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
};

export type Rng = {
  (): number;
  range: (a: number, b: number) => number;
  int: (a: number, b: number) => number;
  pick: <T>(xs: readonly T[]) => T;
  gauss: () => number;
};

/** Deterministic PRNG (mulberry32): the same seed always yields the same film. */
export const rng = (seed: number | string): Rng => {
  let a = (typeof seed === 'string' ? hashString(seed) : seed) >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const r = next as Rng;
  r.range = (x, y) => x + (y - x) * next();
  r.int = (x, y) => Math.floor(x + (y - x + 1) * next());
  r.pick = (xs) => xs[Math.floor(next() * xs.length)]!;
  r.gauss = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(TAU * next());
  return r;
};

/** Smooth 1-D value noise in [-1, 1]. */
export const noise1 = (x: number, seed = 0): number => {
  const h = (n: number) => {
    let t = Math.imul((n | 0) ^ (seed * 374761393), 668265263);
    t = Math.imul(t ^ (t >>> 13), 1274126177);
    return ((t ^ (t >>> 16)) >>> 0) / 2147483648 - 1;
  };
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  return lerp(h(i), h(i + 1), u);
};

/**
 * Handheld camera drift: three sines whose periods divide the reel duration,
 * so that a looping reel ends exactly where it began.
 */
export const drift = (t: number, dur: number, seed: number, amp = 1): number => {
  const p = (t / dur) * TAU;
  const k = 1 + (seed % 2);
  return (
    amp *
    (0.6 * Math.sin(p * k + seed * 1.7) +
      0.28 * Math.sin(p * (k + 2) + seed * 4.1) +
      0.12 * Math.sin(p * (k + 5) + seed * 2.3))
  );
};
