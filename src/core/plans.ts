import { beatsOfReel } from './beats.ts';
import { parseChars } from './markup.ts';
import { rng } from './math.ts';
import { fitPen, HANDS, writeOut, type Hand, type PenPlan } from './pen.ts';
import type { Beat, Reel } from './schema.ts';

/*
 * Some templates decide how long a line takes: a hand has to write it, a thumb has to type it.
 * These plans are pure functions of the story, so the clock, the picture and the sound agree.
 */

// ------------------------------------------------------------------ letter

export const LETTER = { x: 132, y: 350, w: 820, lead: 1.2 } as const;
export const handOf = (reel: Pick<Reel, 'props'>): Hand => ((HANDS as readonly string[]).includes(String(reel.props.hand)) ? (reel.props.hand as Hand) : 'elegant');

type Written = Pick<Reel, 'props' | 'hook' | 'body' | 'close'>;
const sizes = new WeakMap<object, number>();
/** One hand, one size: the longest line decides for the whole letter. */
const letterSize = (reel: Written): number => {
  const known = sizes.get(reel);
  if (known) return known;
  const hand = handOf(reel);
  const max = { school: 150, elegant: 140, quick: 130, print: 114 }[hand];
  const texts = beatsOfReel(reel).filter((b) => b.text).map((b) => b.text);
  let size = Math.min(...texts.map((t) => fitPen(t, { hand, width: LETTER.w, height: max * 2.6, min: max * 0.66, max, leading: LETTER.lead }).size));
  // a note on the fridge has an end: everything has to fit on it, with room to sign
  if (reel.props.paper === 'note') {
    const tall = (s: number) => texts.reduce((n, t) => n + writeOut(t, { hand, size: s, width: LETTER.w }).lines, 0) * s * LETTER.lead;
    while (size > max * 0.5 && tall(size) > 700) size *= 0.97;
  }
  sizes.set(reel, size);
  return size;
};

export const letterPlan = (reel: Written, beat: Beat, i: number, seed: number): PenPlan =>
  writeOut(beat.text, { hand: handOf(reel), size: letterSize(reel), width: LETTER.w, leading: LETTER.lead, seed: seed + i * 17, speed: i === 0 ? 1.5 : 1.12 });

// ------------------------------------------------------------------ chat

/** What happens in the text field before the message is sent: characters typed, regretted, deleted. */
export type ChatPlan = { mine: boolean; name: string; keys: { t: number; value: string; kind: 'type' | 'delete' }[]; typing: number; sentAt: number; message: string; hesitates: boolean };

export const isMine = (b: Pick<Beat, 'from'>): boolean => /^(yo|me|i|mi)$/i.test(b.from ?? 'yo');

export const chatPlan = (beat: Beat, i: number, seed: number): ChatPlan => {
  const mine = isMine(beat);
  const r = rng(seed * 31 + i * 977 + 5);
  const chars = parseChars(beat.text);
  const message = chars.filter((c) => !c.strike).map((c) => (c.c === '|' ? ' ' : c.c)).join('').replace(/\s+/g, ' ').trim();
  const hesitates = !beat.text;
  const base = { mine, name: beat.from ?? '', message, hesitates };
  if (hesitates) return { ...base, keys: [], typing: Math.max(0.9, (beat.seconds ?? 2.4) - 0.7), sentAt: Infinity };
  if (!mine) {
    // the other side: three dots for as long as the thought takes
    const typing = beat.animation === 'instant' || i === 0 ? 0 : beat.animation === 'slow' ? 2.6 : Math.min(1.9, 0.7 + message.length * 0.035);
    return { ...base, keys: [], typing, sentAt: typing };
  }
  if (i === 0 && !chars.some((c) => c.strike)) return { ...base, keys: [], typing: 0, sentAt: 0.05 };
  const keys: ChatPlan['keys'] = [];
  let t = 0.12;
  let value = '';
  const quick = i === 0 ? 0.6 : 1;
  for (let k = 0; k < chars.length; k++) {
    const c = chars[k]!;
    if (c.c === '|') continue;
    value += c.c;
    keys.push({ t, value, kind: 'type' });
    t += 0.058 * quick * r.range(0.7, 1.45) + (c.c === ' ' ? 0.03 : 0);
    const next = chars[k + 1];
    if (c.strike && (!next || !next.strike)) {
      t += 0.75 * quick; // reads it again
      let n = 0;
      while (k - n >= 0 && chars[k - n]!.strike) n++;
      for (let d = 0; d < n; d++) {
        value = value.slice(0, -1);
        keys.push({ t, value, kind: 'delete' });
        t += 0.034;
      }
      t += 0.35 * quick;
    }
  }
  return { ...base, keys, typing: 0, sentAt: t + 0.22 };
};

/** Seconds between the start of a scene and the moment its line is complete; null = the template has no plan of its own. */
export const planned = (reel: Written & { template: string }, beat: Beat, i: number, seed: number): number | null => {
  if (reel.template === 'letter' && beat.text) return letterPlan(reel, beat, i, seed).duration;
  if (reel.template === 'chat') {
    const p = chatPlan(beat, i, seed);
    return p.hesitates ? (beat.seconds ?? 2.4) : p.sentAt;
  }
  return null;
};
