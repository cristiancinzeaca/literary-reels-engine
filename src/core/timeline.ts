import { beatsOfReel } from './beats.ts';
import { clamp } from './math.ts';
import { parseWords, plainText, spokenText } from './markup.ts';
import { LIMITS, type Reel, type TemplateId } from './schema.ts';
import { planned } from './plans.ts';
import { TEMPLATE_META, type Span } from './templates.ts';
import { planTyping, type Stroke } from './typing.ts';

export type SpokenWord = { text: string; t0: number; t1: number };
/** What a voice engine returns for one beat. Times are relative to the start of the take. */
export type SpeechTake = { duration: number; words: SpokenWord[] };

export type TimelineBeat = {
  index: number;
  role: 'hook' | 'body' | 'close';
  /** Markup written on the set ('' for an off-screen line). */
  text: string;
  /** What the narrator says ('' when silent). */
  say: string;
  voice: string | null;
  start: number;
  /** Last word heard, or enough time to read it. */
  end: number;
  /** Start of the next beat (or end of the reel). */
  until: number;
  /** Appearance time of every on-screen word. */
  reveal: number[];
  spoken: SpokenWord[];
  /** Seconds the line takes to be written or typed, in templates where somebody does it (0 elsewhere). */
  write: number;
};

export type Timeline = {
  fps: number;
  duration: number;
  frames: number;
  loop: boolean;
  /** Seconds of cross-dissolve into the first frame when looping. */
  loopBlend: number;
  beats: TimelineBeat[];
  strokes: Stroke[];
  signature: { in: number; out: number } | null;
};

export class TimelineError extends Error {
  constructor(
    message: string,
    readonly seconds: number,
    readonly hint: string,
  ) {
    super(message);
    this.name = 'TimelineError';
  }
}

export { beatsOfReel };

/** Seconds a relaxed reader needs on a phone, including the moment it takes to notice a new line. */
export const readingTime = (text: string, cps: number): number => Math.max(1.5, 0.6 + plainText(text).length / cps);

const mix3 = ([a, b, c]: Span, k: number): number => (k < 0 ? b + (b - a) * k : b + (c - b) * k);

/**
 * Lays the scenes out in time. Speech, typing and handwriting have fixed durations; only the silences
 * (between scenes, before the turn, after the close) flex to reach the wanted length. A scene can ask
 * for a minimum time on screen with `seconds` and for a dramatic silence with `pause`.
 */
export const buildTimeline = (
  reel: Reel & { template: TemplateId },
  opts: { takes?: (SpeechTake | null)[]; seed?: number } = {},
): Timeline => {
  const meta = TEMPLATE_META[reel.template];
  const { pace } = meta;
  const beats = beatsOfReel(reel);
  const seed = opts.seed ?? 1;
  const loop = reel.loop ?? meta.loop;
  const typed = reel.template === 'typewriter';
  const maxSeconds = reel.maxSeconds;

  let row = 0;
  const measured = beats.map((b, i) => {
    const take = opts.takes?.[i] ?? null;
    const plan = typed && b.text ? planTyping(b.text, { beat: i, seed, firstRow: row, quick: i === 0, regret: i === beats.length - 1 ? 1.5 : undefined }) : null;
    if (plan) row += plan.rows;
    const write = planned(reel, b, i, seed);
    const read = b.text ? readingTime(b.text, pace.cps) : 0;
    // A line that is only read stays long enough to be read; one that is written by hand is read while it is written.
    const silent = write !== null ? write + (b.text ? Math.max(0.5, read * 0.45) : 0) : plan ? plan.duration + 0.25 : read;
    const wordless = !b.text && !take ? (b.seconds ?? 1.8) : 0;
    return { take, plan, write: write ?? 0, dur: Math.max(take?.duration ?? 0, take && write === null && !plan ? 0 : silent, wordless) };
  });

  const last = beats.length - 1;
  const offscreenClose = !beats[last]!.text;
  /** Length of every scene when the silences are stretched by k in [-1, 1]. */
  const slots = (k: number): number[] =>
    beats.map((b, i) => {
      const quiet = i === last ? mix3(pace.tail, k) + (offscreenClose ? 0.8 : 0) : i === last - 1 ? mix3(pace.turn, k) : mix3(pace.gap, k);
      return Math.max(measured[i]!.dur + b.pause + quiet, b.seconds ?? 0);
    });
  const total = (k: number) => pace.lead + slots(k).reduce((x, y) => x + y, 0);

  const target = reel.seconds ?? clamp(total(0), LIMITS.minSeconds + 0.4, maxSeconds - 0.2);
  const shortest = total(-1);
  if (shortest > maxSeconds + 0.001) {
    const over = shortest - maxSeconds;
    throw new TimelineError(
      `the story needs ${shortest.toFixed(1)} s even with the shortest silences; the limit is ${maxSeconds} s`,
      over,
      `cut about ${Math.ceil(over * pace.cps)} characters, remove one scene, or allow a longer film with "duration": { "max": ${Math.min(LIMITS.hardMaxSeconds, Math.ceil(shortest + 1))} }`,
    );
  }
  let lo = -1;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (total(mid) < target) lo = mid;
    else hi = mid;
  }
  const k = total(1) <= target ? 1 : total(-1) >= target ? -1 : (lo + hi) / 2;
  const lengths = slots(k);
  // A very short text: hold the final image rather than padding every pause.
  const frames = Math.round(clamp(total(k), LIMITS.minSeconds, maxSeconds) * LIMITS.fps);
  const duration = frames / LIMITS.fps;

  let t = pace.lead;
  const strokes: Stroke[] = [];
  const out: TimelineBeat[] = beats.map((b, i) => {
    const { take, plan, dur, write } = measured[i]!;
    const start = t;
    const end = start + dur;
    const words = parseWords(b.text);
    if (plan) {
      const stretch = take ? Math.max(1, (take.duration * 0.96) / plan.duration) : 1;
      for (const s of plan.strokes) strokes.push({ ...s, t: start + s.t * stretch });
      const end0 = plan.strokes.at(-1)!;
      // next line; after the last word the paper is fed twice, to leave room for the signature
      strokes.push({ t: i < last ? end + 0.02 : end + 0.3, ch: i < last ? '' : 'feed', row: end0.row, col: end0.col + 1, kind: 'return', beat: i });
    }
    const spoken = (take?.words ?? []).map((w) => ({ text: w.text, t0: start + w.t0, t1: start + w.t1 }));
    const chat = reel.template === 'chat';
    const beat: TimelineBeat = {
      index: i,
      role: i === 0 ? 'hook' : i === last ? 'close' : 'body',
      text: b.text,
      say: take ? (b.say ?? spokenText(b.text)) : '',
      voice: take ? (b.voice ?? null) : null,
      start,
      end,
      until: duration,
      // a message lands whole; everything else arrives word by word
      reveal: chat ? words.map(() => start + write) : write > 0 ? words.map((_, j) => start + (write * (j + 0.9)) / words.length) : revealTimes(words.map((w) => w.text), start, dur, i === 0, spoken, b.say === undefined),
      spoken,
      write,
    };
    t += lengths[i]!;
    return beat;
  });
  out.forEach((b, i) => {
    b.until = out[i + 1]?.start ?? duration;
  });
  strokes.sort((a, b) => a.t - b.t);

  const close = out[last]!;
  // the last line stands alone before the author signs
  const signature =
    reel.signature === false
      ? null
      : { in: Math.min(close.end + (offscreenClose ? 1.7 : 1.15), duration - 1.7), out: loop ? duration - 0.42 : duration };

  return { fps: LIMITS.fps, duration, frames, loop, loopBlend: loop ? 0.4 : 0, beats: out, strokes, signature };
};

/**
 * On-screen words follow the voice when both say the same thing. The hook never waits for it:
 * it is complete within the first two seconds even if the narrator is still speaking.
 */
const revealTimes = (
  words: string[],
  start: number,
  dur: number,
  hook: boolean,
  spoken: SpokenWord[],
  sameText: boolean,
): number[] => {
  const n = words.length;
  if (n === 0) return [];
  let times: number[];
  if (sameText && spoken.length > 0) {
    const s = spoken.length;
    times = words.map((_, i) => spoken[Math.min(s - 1, Math.round((i / Math.max(1, n - 1)) * (s - 1)))]!.t0 - 0.07);
    if (s === n) times = spoken.map((w) => w.t0 - 0.07);
  } else {
    let acc = 0;
    const steps = words.map((w) => {
      const v = acc;
      acc += 0.07 + 0.016 * w.length;
      return v;
    });
    const span = Math.min(dur * 0.62, acc);
    times = steps.map((s) => start + (s / (acc || 1)) * span);
  }
  if (hook) {
    const latest = Math.max(start + 0.05, Math.min(1.5, start + 1.25));
    times = times.map((x, i) => Math.min(x, start + (n > 1 ? (i / (n - 1)) * (latest - start) : 0)));
  }
  return times.map((x) => Math.max(0, x));
};

/** SubRip file for accessibility and for platforms that accept captions. */
export const toSrt = (tl: Timeline): string => {
  const stamp = (s: number) => {
    const ms = Math.max(0, Math.round(s * 1000));
    const p = (n: number, w = 2) => String(n).padStart(w, '0');
    return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
  };
  return tl.beats
    .filter((b) => b.say || b.text)
    .map((b, i) => {
      const text = b.say || spokenText(b.text) || plainText(b.text);
      const out = Math.min(b.until - 0.04, Math.max(b.end + 0.5, b.start + 1));
      return `${i + 1}\n${stamp(b.start)} --> ${stamp(out)}\n${text}\n`;
    })
    .join('\n');
};
