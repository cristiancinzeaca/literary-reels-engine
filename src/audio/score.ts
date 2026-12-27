import { clamp, rng, type Rng } from '../core/math.ts';
import type { MoodId } from '../core/schema.ts';
import type { Timeline } from '../core/timeline.ts';
import { biquad, eachChannel, peak, place, scale, SR, stereo, tape, warm, wrap, type Stereo } from './dsp.ts';
import { note, type Instrument } from './instruments.ts';
import { reverb, type Space } from './reverb.ts';

/*
 * The score is written against the text, not under it:
 *   - every line of the script gets its own chord, so harmony moves when meaning moves;
 *   - melody answers in the pauses instead of competing with the narrator;
 *   - before the last line the music stops. The silence is the loudest cue in the film;
 *   - the final chord arrives after the last word, and in a loop it leads back to the first.
 */
type Note = { inst: Instrument; t: number; dur: number; midi: number; vel: number; pan?: number };
type Segment = { i: number; start: number; end: number; until: number; last: boolean };
type Ctx = { tl: Timeline; r: Rng; segs: Segment[]; turn: number; close: Segment; D: number };
type Writer = (c: Ctx) => Note[];

/** Reads a chord name-free: [bass, ...inner voices, top]. */
type Chord = readonly number[];

const human = (r: Rng, s = 0.012) => r.gauss() * s;

/** Nostalgia. One hand, felt between hammer and string, B minor that keeps looking at G. */
const feltPiano: Writer = ({ r, segs, close, turn, D }) => {
  const cycle: Chord[] = [
    [47, 54, 61, 62, 66],
    [43, 50, 59, 62, 69],
    [42, 50, 57, 64, 69],
    [45, 52, 57, 62, 64],
    [40, 47, 55, 59, 66],
    [42, 49, 57, 61, 64],
  ];
  const out: Note[] = [];
  segs.slice(0, -1).forEach((s, k) => {
    const c = cycle[k % cycle.length]!;
    const stop = s.i === segs.length - 2 ? turn : s.until - 0.05;
    out.push({ inst: 'felt', t: s.start - 0.12 + human(r), dur: Math.min(3.6, s.until - s.start), midi: c[0]!, vel: 0.46 });
    // broken chord, a little late, like somebody remembering where the notes are
    let t = s.start + 0.42;
    const order = r() < 0.5 ? [1, 2, 3, 2, 4, 3, 1, 2] : [1, 3, 2, 3, 4, 2, 3, 1];
    for (let j = 0; t < stop - 0.2; j++) {
      out.push({ inst: 'felt', t: t + human(r, 0.016), dur: 1.5, midi: c[order[j % 8]!]!, vel: 0.24 + 0.09 * r() });
      t += 0.46 + (j % 4 === 3 ? 0.10 : 0);
    }
    // the answer, in the gap after the voice
    if (s.end + 0.08 < stop) out.push({ inst: 'felt', t: s.end + 0.1 + human(r), dur: 2.4, midi: c[4]! + 12, vel: 0.4 });
  });
  // the turn: nothing. Then one low G under the last word, and the rest after it.
  out.push({ inst: 'felt', t: close.start - 0.02, dur: 4, midi: 43, vel: 0.44 });
  const after = close.end + 0.22;
  [50, 59, 62, 66, 73, 78].forEach((m, j) => {
    const t = after + j * 0.40 + human(r, 0.02);
    if (t < D + 1) out.push({ inst: 'felt', t, dur: 4.2, midi: m, vel: 0.4 - j * 0.025 });
  });
  if (D - after > 3.6) out.push({ inst: 'felt', t: D - 0.95, dur: 2.6, midi: 54, vel: 0.24 });
  return out;
};

/** Existentialism. A low D that was there before anybody spoke, and strings that cannot settle. */
const coldStrings: Writer = ({ r, segs, close, turn, D }) => {
  const cycle: Chord[] = [
    [57, 64, 65],
    [58, 62, 65],
    [56, 62, 65],
    [55, 62, 66],
    [57, 61, 64],
  ];
  const out: Note[] = [{ inst: 'drone', t: 0.1, dur: turn - 0.4, midi: 38, vel: 0.62 }, { inst: 'drone', t: 0.6, dur: turn - 0.9, midi: 26, vel: 0.5 }];
  segs.slice(0, -1).forEach((s, k) => {
    const c = cycle[k % cycle.length]!;
    const stop = s.i === segs.length - 2 ? turn : s.until + 0.35;
    const at = Math.max(0.35, s.start - 0.15);
    c.forEach((m, j) => out.push({ inst: 'strings', t: at + j * 0.13, dur: Math.max(0.8, stop - at - 0.25), midi: m, vel: 0.40 + 0.07 * k, pan: -0.35 + j * 0.35 }));
    if (s.end + 0.1 < stop) out.push({ inst: 'glass', t: s.end - 0.05, dur: Math.max(1.0, stop - s.end), midi: r.pick([81, 86, 88]), vel: 0.42, pan: 0.3 });
  });
  // after the last word the ground is still there
  out.push({ inst: 'drone', t: close.end + 0.15, dur: Math.max(1, D - close.end - 0.4), midi: 26, vel: 0.62 });
  out.push({ inst: 'glass', t: close.end + 0.35, dur: Math.max(1, D - close.end - 0.7), midi: 81, vel: 0.34 });
  out.push({ inst: 'felt', t: close.end + 0.2, dur: 4, midi: 38, vel: 0.4 });
  return out;
};

/** Psychology. A repeated note that nobody can get out of their head. */
const pulse: Writer = ({ r, segs, close, turn, D }) => {
  const cycle: Chord[] = [
    [40, 59, 64, 67],
    [36, 59, 64, 67],
    [41, 60, 65, 69],
    [40, 59, 63, 66],
    [38, 57, 62, 65],
  ];
  const out: Note[] = [];
  const step = 0.3;
  const first = segs[0]!.start - 0.1;
  for (let j = 0; first + j * step < turn; j++) {
    const t = Math.max(0.02, first + j * step);
    const s = [...segs].reverse().find((x) => x.start <= t + 0.1) ?? segs[0]!;
    const c = cycle[s.i % cycle.length]!;
    const m = [c[2]!, c[1]!, c[2]!, c[3]!, c[2]!, c[1]!][j % 6]!;
    const grow = t / Math.max(1, turn);
    out.push({ inst: 'felt', t: t + human(r, 0.004), dur: 0.34, midi: m, vel: 0.20 + 0.16 * grow + (j % 6 === 0 ? 0.08 : 0), pan: j % 2 ? 0.22 : -0.22 });
  }
  segs.slice(0, -1).forEach((s) => {
    const c = cycle[s.i % cycle.length]!;
    out.push({ inst: 'felt', t: Math.max(0, s.start - 0.1), dur: 2.6, midi: c[0]!, vel: 0.46 });
    out.push({ inst: 'glass', t: s.start, dur: Math.max(1, Math.min(s.until, turn) - s.start - 0.3), midi: c[3]! + 12, vel: 0.30, pan: 0.35 });
  });
  out.push({ inst: 'felt', t: close.end + 0.12, dur: 4, midi: 28, vel: 0.5 }, { inst: 'felt', t: close.end + 0.12, dur: 4, midi: 40, vel: 0.36 });
  out.push({ inst: 'glass', t: close.end + 0.3, dur: Math.max(1, D - close.end - 0.7), midi: 77, vel: 0.36 }, { inst: 'glass', t: close.end + 0.9, dur: Math.max(0.8, D - close.end - 1.3), midi: 76, vel: 0.28 });
  return out;
};

/** Philosophy. Four voices moving one step at a time, as in an old chorale. */
const chamber: Writer = ({ r, segs, close, turn, D }) => {
  const cycle: Chord[] = [
    [40, 52, 59, 64, 67],
    [45, 52, 60, 64, 69],
    [38, 54, 57, 62, 66],
    [43, 55, 59, 62, 67],
    [36, 52, 60, 64, 67],
    [47, 54, 59, 63, 66],
  ];
  const out: Note[] = [];
  segs.slice(0, -1).forEach((s, k) => {
    const c = cycle[k % cycle.length]!;
    const stop = s.i === segs.length - 2 ? turn : s.until + 0.3;
    const at = Math.max(0.02, s.start - 0.22);
    c.forEach((m, j) => out.push({ inst: 'strings', t: at + (j ? 0.05 * j : 0), dur: Math.max(0.8, stop - at - 0.2), midi: m, vel: (j === 0 ? 0.5 : 0.36) + 0.03 * k, pan: [-0.1, 0.3, -0.35, 0.15, -0.2][j]! }));
    if (s.end + 0.1 < stop) out.push({ inst: 'felt', t: s.end + 0.06 + human(r), dur: 2.6, midi: c[4]! + 12, vel: 0.34 });
    if (s.end + 0.75 < stop) out.push({ inst: 'felt', t: s.end + 0.62 + human(r), dur: 2.2, midi: c[3]! + 12, vel: 0.27 });
  });
  [40, 52, 59, 66].forEach((m, j) => out.push({ inst: 'strings', t: close.end - 0.1 + j * 0.08, dur: Math.max(1.2, D - close.end - 0.3), midi: m, vel: 0.40, pan: [0, 0.3, -0.3, 0.1][j]! }));
  out.push({ inst: 'felt', t: close.end + 0.32, dur: 4, midi: 71, vel: 0.36 }, { inst: 'felt', t: close.end + 0.95, dur: 4, midi: 78, vel: 0.27 });
  return out;
};

/** Relationships. Two pianos in two rooms. One asks, the other answers; at the end one of them does not. */
const duet: Writer = ({ r, segs, close, turn, D }) => {
  const ask: Chord[] = [[43, 50, 58], [39, 51, 58], [46, 53, 62], [41, 48, 57], [36, 48, 55]];
  const answer: Chord[] = [[74, 70], [75, 70], [74, 77], [72, 69], [70, 67]];
  const out: Note[] = [];
  segs.slice(0, -1).forEach((s, k) => {
    const c = ask[k % ask.length]!;
    const stop = s.i === segs.length - 2 ? turn : s.until - 0.05;
    c.forEach((m, j) => {
      const t = s.start - 0.08 + j * 0.44 + human(r);
      if (t < stop) out.push({ inst: 'felt', t: Math.max(0, t), dur: 2.6, midi: m, vel: 0.42 - 0.05 * j, pan: -0.62 });
    });
    const again = s.start + 1.7;
    if (again < stop - 0.4) out.push({ inst: 'felt', t: again + human(r), dur: 2, midi: c[1]!, vel: 0.28, pan: -0.62 });
    answer[k % answer.length]!.forEach((m, j) => {
      const t = s.end + 0.08 + j * 0.42 + human(r, 0.02);
      if (t < stop + 0.1) out.push({ inst: 'felt', t, dur: 2.4, midi: m, vel: 0.36 - 0.05 * j, pan: 0.62 });
    });
  });
  // the left piano asks once more. The right one has gone.
  [43, 50, 58, 62].forEach((m, j) => out.push({ inst: 'felt', t: close.end + 0.18 + j * 0.46 + human(r, 0.02), dur: 4.4, midi: m, vel: 0.42 - 0.05 * j, pan: -0.62 }));
  if (D - close.end > 2.9) out.push({ inst: 'felt', t: close.end + 2.35, dur: 3, midi: 57, vel: 0.24, pan: -0.62 });
  return out;
};

/** Satire. A waltz played by people who have not been paid. */
const crookedWaltz: Writer = ({ r, segs, close, turn, D, tl }) => {
  const chords: { bass: number; up: Chord; tune: Chord }[] = [
    { bass: 36, up: [55, 60, 63], tune: [79, 80, 79, 75] },
    { bass: 41, up: [56, 60, 65], tune: [77, 80, 84, 80] },
    { bass: 43, up: [55, 59, 65], tune: [83, 80, 79, 77] },
    { bass: 36, up: [55, 60, 63], tune: [75, 79, 78, 79] },
    { bass: 44, up: [56, 60, 63], tune: [84, 82, 80, 79] },
    { bass: 38, up: [56, 60, 65], tune: [77, 74, 80, 77] },
  ];
  const out: Note[] = [];
  const bars = Math.max(4, Math.round(D / 1.29));
  const bar = tl.loop ? D / bars : 1.29;
  const q = bar / 3;
  for (let b = 0; b * bar < D; b++) {
    const t = b * bar + 0.03;
    if (t > turn - 0.3 && t < close.end + 0.1) continue; // the band stops dead
    const s = [...segs].reverse().find((x) => x.start - 0.25 <= t) ?? segs[0]!;
    const c = chords[(s.i + (b % 4 === 3 ? 2 : 0)) % chords.length]!;
    const after = t >= close.end;
    out.push({ inst: 'bass', t, dur: 0.6, midi: b % 2 ? c.bass + 7 - 12 * Number(c.bass > 40) : c.bass, vel: 0.62 });
    for (const k of [1, 2]) for (const m of c.up) out.push({ inst: k === 2 && b % 4 === 2 ? 'upright' : 'pizz', t: t + k * q + human(r, 0.006) + (k === 2 ? 0.012 : 0), dur: 0.16, midi: m, vel: (after ? 0.24 : 0.32) - 0.03 * k });
    if (!after && b % 2 === 0) c.tune.forEach((m, j) => {
      const at = t + [0, 1.5, 2, 3][j]! * q;
      if (at < turn - 0.2) out.push({ inst: j === 3 && b % 4 === 2 ? 'upright' : 'celesta', t: at + human(r, 0.008), dur: 0.5, midi: m - (b % 4 === 2 && j === 1 ? 1 : 0), vel: 0.40 - 0.03 * j, pan: 0.25 });
    });
  }
  out.push({ inst: 'celesta', t: close.end + 0.16, dur: 1, midi: 84, vel: 0.4, pan: 0.2 }, { inst: 'celesta', t: close.end + 0.44, dur: 1, midi: 83, vel: 0.34, pan: 0.2 }, { inst: 'bass', t: close.end + 0.82, dur: 1, midi: 36, vel: 0.6 });
  return out;
};

/** Dark humour. A funeral march with one leg shorter than the other. */
const limpingMarch: Writer = ({ r, segs, close, turn, D, tl }) => {
  const chords: { bass: number; up: Chord; tail: Chord }[] = [
    { bass: 41, up: [53, 56, 60], tail: [72, 75, 73] },
    { bass: 39, up: [54, 58, 61], tail: [73, 70, 68] },
    { bass: 37, up: [53, 56, 61], tail: [68, 72, 75] },
    { bass: 36, up: [52, 58, 60], tail: [70, 67, 64] },
  ];
  const out: Note[] = [];
  const n = Math.max(3, Math.round(D / 2.9));
  const bar = tl.loop ? D / n : 2.9;
  const limp = [0, 0.27, 0.56, 0.80]; // the third step arrives late, the fourth hurries
  for (let b = 0; b * bar < D; b++) {
    const s = [...segs].reverse().find((x) => x.start - 0.3 <= b * bar) ?? segs[0]!;
    const c = chords[(s.i + (b % 2)) % chords.length]!;
    limp.forEach((p, j) => {
      const t = b * bar + p * bar + 0.04;
      if (t > turn - 0.1 && t < close.end + 0.2) return;
      const after = t >= close.end;
      if (j === 0 || j === 2) out.push({ inst: 'bass', t, dur: 1, midi: j ? c.bass - 5 + 12 * Number(c.bass < 40) : c.bass, vel: after ? 0.46 : 0.62 }, { inst: 'felt', t, dur: 0.5, midi: c.bass, vel: 0.28 });
      else for (const m of c.up) out.push({ inst: 'felt', t: t + human(r, 0.006), dur: 0.16, midi: m, vel: (after ? 0.18 : 0.26) - 0.02 * j, pan: -0.15 });
    });
  }
  // a small, tactless comment after each line
  segs.slice(0, -1).forEach((s, k) => {
    const c = chords[s.i % chords.length]!;
    const stop = s.i === segs.length - 2 ? turn : s.until;
    c.tail.forEach((m, j) => {
      const t = s.end + 0.05 + j * 0.2;
      if (t < stop) out.push({ inst: k % 2 ? 'celesta' : 'pizz', t: t + human(r, 0.006), dur: 0.4, midi: m, vel: 0.34 - 0.03 * j, pan: 0.35 });
    });
  });
  [41, 53, 56, 60].forEach((m, j) => out.push({ inst: 'felt', t: close.end + 0.35 + j * 0.03, dur: 4.5, midi: m, vel: 0.34 }));
  out.push({ inst: 'celesta', t: close.end + 1.25, dur: 1, midi: 79, vel: 0.28, pan: 0.3 });
  return out;
};

const MOODS: Record<MoodId, { write: Writer; tapeMs: number; tone: number }> = {
  'felt-piano': { write: feltPiano, tapeMs: 1.5, tone: 5200 },
  'cold-strings': { write: coldStrings, tapeMs: 0.5, tone: 7500 },
  pulse: { write: pulse, tapeMs: 0.4, tone: 6500 },
  chamber: { write: chamber, tapeMs: 0.6, tone: 7000 },
  duet: { write: duet, tapeMs: 1.0, tone: 5400 },
  'crooked-waltz': { write: crookedWaltz, tapeMs: 1.3, tone: 6200 },
  'limping-march': { write: limpingMarch, tapeMs: 0.9, tone: 5600 },
};

const SENDS: Record<Instrument, readonly [Space, number]> = {
  felt: ['hall', 0.42], upright: ['room', 0.34], strings: ['hall', 0.7], glass: ['cathedral', 0.75],
  celesta: ['hall', 0.45], pizz: ['room', 0.40], bass: ['room', 0.22], drone: ['hall', 0.25],
};

/** Composes and renders the score for one reel. The same timeline and seed give the same music. */
export const renderScore = (mood: MoodId, tl: Timeline, seed: number): Stereo => {
  const D = tl.duration;
  const segs: Segment[] = tl.beats.map((b, i) => ({ i, start: b.start, end: b.end, until: b.until, last: i === tl.beats.length - 1 }));
  const close = segs[segs.length - 1]!;
  const prev = segs[segs.length - 2]!;
  // music leaves shortly after the penultimate line and does not come back until the turn has landed
  const turn = Math.min(close.start - 0.35, prev.end + 0.25 + (close.start - prev.end) * 0.12);
  const cfg = MOODS[mood];
  const notes = cfg.write({ tl, r: rng(seed + 1234), segs, turn, close, D });

  const buses = new Map<Instrument, Stereo>();
  notes.forEach((n, i) => {
    if (n.t > D + 0.5 || n.dur <= 0) return;
    let bus = buses.get(n.inst);
    if (!bus) buses.set(n.inst, (bus = stereo(D + 8)));
    place(bus, note(n.inst, n.midi, n.dur, clamp(n.vel, 0.05, 1), seed + i), Math.max(0, n.t), 1, n.pan ?? 0);
  });
  const mix = stereo(D + 14);
  for (const [inst, bus] of buses) {
    const [space, wet] = SENDS[inst];
    place(mix, reverb(bus, space, wet, 1, inst === 'bass' || inst === 'drone' ? 90 : 180), 0);
  }
  // an old tape machine, a gentle top, no rumble
  const wow = Math.max(1, Math.round(0.55 * D)) / D;
  tape(mix, cfg.tapeMs, wow, seed % 6);
  eachChannel(mix, (x) => {
    biquad(x, 'hp', 34, 0.7);
    biquad(x, 'lp', cfg.tone * 1.5, 0.6);
    biquad(x, 'hishelf', cfg.tone, 0.7, -2.5);
    biquad(x, 'loshelf', 180, 0.7, 1.2);
  });
  scale(mix, 0.5 / (peak(mix) || 1));
  warm(mix, 0.9);
  if (tl.loop) return wrap(mix, D);
  const n = Math.round(D * SR);
  const cut = { l: mix.l.slice(0, n), r: mix.r.slice(0, n) };
  const f = Math.round(0.9 * SR);
  eachChannel(cut, (x) => {
    for (let i = 0; i < f; i++) x[n - 1 - i]! *= Math.pow(i / f, 1.2);
  });
  return cut;
};

export const MOOD_NOTES: Record<MoodId, string> = {
  'felt-piano': 'solo felt piano, slow broken chords, tape wow',
  'cold-strings': 'low drone, unsettled muted strings, glass harmonics',
  pulse: 'obsessive repeated piano note, glass, stops dead at the turn',
  chamber: 'muted string chorale with single piano notes',
  duet: 'two pianos, left asks and right answers, until it does not',
  'crooked-waltz': 'pizzicato and celesta waltz with wrong notes',
  'limping-march': 'plucked bass and dry piano march with a late third step',
};
