import { beatsOfReel } from '../core/beats.ts';
import { parseChars, plainText } from '../core/markup.ts';
import { canWrite } from '../core/pen.ts';
import type { ResolvedReel } from '../core/resolve.ts';
import { FOLEY_IDS, TEMPLATE_META } from '../core/templates.ts';
import type { Timeline } from '../core/timeline.ts';
import { checkLanguage } from './language.ts';
import type { Check } from './types.ts';

const STRIKES = ['typewriter', 'letter', 'chat', 'blank-page'];
const nameOf = (i: number, n: number): string => (i === 0 ? 'hook' : i === n - 1 ? 'close' : `scenes[${i - 1}]`);

/** An option that does not exist would be ignored in silence, and the film would not be the one that was asked for. */
const checkOptions = (reel: ResolvedReel): Check[] => {
  const known = TEMPLATE_META[reel.template].props;
  return Object.entries(reel.props).flatMap(([key, v]): Check[] => {
    const p = known.find((x) => x.key === key);
    if (!p) return [{ id: 'options', level: 'warn', value: key, message: `"${reel.template}" has no option "${key}"`, hint: known.length ? `it knows ${known.map((x) => x.key).join(', ')}` : 'this template has no options' }];
    // only when the documentation is a closed list of words
    const words = [...p.type.matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
    const closed = words.length > 1 && !p.type.replace(/"[^"]+"/g, '').replace(/[|\s]/g, '').length;
    return closed && typeof v === 'string' && !words.includes(v) ? [{ id: 'options', level: 'fail', value: v, message: `"${key}" cannot be "${v}" in "${reel.template}"`, hint: `choose ${words.join(', ')}` }] : [];
  });
};

/** What can be judged before spending a second of render time. */
export const checkText = (reel: ResolvedReel): Check[] => {
  const out: Check[] = [];
  const meta = TEMPLATE_META[reel.template];
  const beats = beatsOfReel(reel);
  const receipt = reel.template === 'receipt';
  const hook = (plainText(reel.hook.text) || reel.hook.say || '').replace(receipt ? /\|.*/ : /^$/, '');
  if (!hook) out.push({ id: 'hook-length', level: 'fail', message: 'the first scene has no words', hint: 'the story has to start speaking before two seconds' });
  const words = hook.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  out.push({
    id: 'hook-length', level: words > 11 ? 'fail' : words > 9 ? 'warn' : 'pass', value: words, limit: 9,
    message: `the hook has ${words} words`, hint: words > 9 ? 'nobody finishes a longer sentence before deciding to scroll: keep the image, drop the explanation' : undefined,
  });
  beats.forEach((b, i) => {
    const role = i === 0 ? 'hook' : i === beats.length - 1 ? 'close' : 'body';
    const label = nameOf(i, beats.length);
    const text = plainText(b.text);
    const max = meta.limits[role];
    if (text.length > max) {
      out.push({ id: 'line-length', level: text.length > max * 1.45 ? 'fail' : 'warn', value: text.length, limit: max, message: `${label} has ${text.length} characters; "${reel.template}" reads well up to ${max}`, hint: `shorten it, split it into two scenes, or use a template with more room` });
    }
    if (b.animation && meta.animations && !meta.animations.includes(b.animation)) out.push({ id: 'animation', level: 'warn', value: b.animation, message: `${label}: "${reel.template}" has no animation "${b.animation}"`, hint: `it knows ${meta.animations.join(', ')}` });
    if (b.image && !meta.images) out.push({ id: 'image-unused', level: 'warn', value: b.image, message: `${label}: "${reel.template}" does not show pictures`, hint: 'use photograph, slides or engraving' });
    if (reel.template === 'letter' && [...plainText(b.text)].some((c) => !canWrite(c))) out.push({ id: 'glyphs', level: 'fail', value: [...plainText(b.text)].filter((c) => !canWrite(c)).join(' '), message: `${label}: the handwriting has no such character`, hint: 'use letters, figures and ordinary punctuation' });
    for (const src of [b.text, b.say ?? '']) {
      if (!src) continue;
      const q = plainText(src);
      if (q.includes('?') && !q.includes('¿')) out.push({ id: 'spanish-punctuation', level: 'fail', value: q, message: `${label}: question without the opening mark ¿`, hint: 'write ¿...?' });
      if (q.includes('!') && !q.includes('¡')) out.push({ id: 'spanish-punctuation', level: 'fail', value: q, message: `${label}: exclamation without the opening mark ¡`, hint: 'write ¡...!' });
      if (/"/.test(q)) out.push({ id: 'spanish-punctuation', level: 'warn', value: q, message: `${label}: straight quotes`, hint: 'Spanish print uses «...»' });
      if (/^-\s?\S/.test(q)) out.push({ id: 'spanish-punctuation', level: 'warn', value: q, message: `${label}: dialogue opened with a hyphen`, hint: 'use the dialogue dash —' });
      if (/\.\.\./.test(q)) out.push({ id: 'spanish-punctuation', level: 'warn', value: q, message: `${label}: three dots instead of …`, hint: 'use the single character …' });
      if (/\p{Extended_Pictographic}/u.test(q)) out.push({ id: 'glyphs', level: 'fail', value: q, message: `${label}: emoji cannot be typeset in these sets`, hint: 'emoji belong in facebook.description, if anywhere' });
      const odd = [...new Set([...q].filter((c) => !/[\u0020-\u007e\u00a0-\u00ff\u0131\u0152\u0153\u2013\u2014\u2018-\u201e\u2020-\u2022\u2026\u20ac]/u.test(c) && !/\p{Extended_Pictographic}/u.test(c)))];
      if (odd.length) out.push({ id: 'glyphs', level: 'fail', value: odd.join(' '), message: `${label}: the fonts have no glyph for ${odd.join(' ')}`, hint: 'use Latin characters' });
    }
    if (parseChars(b.text).some((c) => c.strike) && !STRIKES.includes(reel.template)) out.push({ id: 'markup', level: 'warn', message: `${label}: ~~struck text~~ is only drawn as a line in "${reel.template}"`, hint: `the regret is acted out in ${STRIKES.slice(0, 3).join(', ')}` });
  });
  if (beats.length > meta.limits.beats + 1) out.push({ id: 'beats', level: 'warn', value: beats.length, limit: meta.limits.beats, message: `${beats.length} lines is a lot for "${reel.template}"`, hint: 'the last line lands harder after fewer' });
  if (meta.images === 'required' && !beats.some((b) => b.image)) out.push({ id: 'image-missing', level: 'fail', message: `"${reel.template}" needs at least one picture`, hint: 'add "image": "asset:<id>" to the first scene; see `npm run assets -- --kind background`' });
  for (const [i, b] of beats.entries()) for (const c of b.sounds) if (!(FOLEY_IDS as readonly string[]).includes(c.sound) && !/[:/.]/.test(c.sound)) out.push({ id: 'sound', level: 'fail', value: c.sound, message: `${nameOf(i, beats.length)}: there is no sound called "${c.sound}"`, hint: 'list them with `npm run assets -- --kind sound`, or write "asset:<id>" for a file of yours' });
  const work = reel.signature && typeof reel.signature === 'object' ? reel.signature.work : undefined;
  out.push(...checkLanguage(beats.flatMap((b) => [plainText(b.text), b.say ?? '']).filter(Boolean), reel.post.caption, work));
  const options = checkOptions(reel);
  out.push(...(options.length ? options : [{ id: 'options', level: 'pass' as const, message: 'every option exists' }]));
  if (!out.some((c) => c.id === 'spanish-punctuation')) out.push({ id: 'spanish-punctuation', level: 'pass', message: 'Spanish punctuation is correct' });
  if (!out.some((c) => c.id === 'line-length')) out.push({ id: 'line-length', level: 'pass', message: 'every line fits its set' });
  return out;
};

/** Rhythm: is there time to read, does the hook land in two seconds, do subtitles and voice agree? */
export const checkTiming = (reel: ResolvedReel, tl: Timeline): Check[] => {
  const out: Check[] = [];
  const h = tl.beats[0]!;
  const byHand = h.write > 0 && reel.template === 'letter';
  const typed = tl.strokes.filter((s) => s.beat === 0 && s.kind !== 'return');
  const at = typed.length ? typed.at(-1)!.t : byHand ? h.start + h.write : h.text ? (h.reveal.at(-1) ?? h.start) + (h.write ? 0 : 0.3) : h.start;
  // a hand that writes is already a story: the viewer reads along
  const [good, fine] = byHand ? [3.2, 4.2] : typed.length ? [2.3, 3] : [2, 2.45];
  out.push({ id: 'hook-time', level: at <= good ? 'pass' : at <= fine ? 'warn' : 'fail', value: round(at), limit: good, message: `the hook is complete at ${at.toFixed(2)} s`, hint: at > good ? 'shorten the hook' : undefined });
  const [min, max] = [12, reel.maxSeconds];
  out.push({ id: 'duration', level: tl.duration >= min - 0.01 && tl.duration <= max + 0.01 ? 'pass' : 'fail', value: round(tl.duration), limit: `${min}-${max}`, message: `${tl.duration.toFixed(1)} s` });

  let worst = { cps: 0, index: -1, text: '', shown: 0 };
  let brief = { shown: 99, index: -1, text: '' };
  const textOf = (b: (typeof tl.beats)[number]): string => plainText(b.text || (reel.subtitles === 'off' ? '' : b.say));
  const leaves = (b: (typeof tl.beats)[number]): number => (b.role === 'close' ? tl.duration - (tl.loop ? 0.4 : 0.1) : b.until - 0.2);
  for (const [i, b] of tl.beats.entries()) {
    const text = textOf(b);
    if (!text) continue;
    // what is written by hand or typed is read while it appears
    const from = b.write || typed.length ? b.start : (b.reveal[0] ?? b.start);
    let shown = leaves(b) - from;
    let cps = text.length / Math.max(0.1, shown);
    // a message stays on the screen when the next one arrives: the two are read in the time of the two
    const next = reel.template === 'chat' ? tl.beats[i + 1] : undefined;
    if (next) {
      shown = leaves(next) - from;
      cps = Math.min(cps, (text.length + textOf(next).length) / Math.max(0.1, shown));
    }
    if (cps > worst.cps) worst = { cps, index: b.index, text, shown };
    if (shown < brief.shown) brief = { shown, index: b.index, text };
  }
  out.push({ id: 'reading-speed', level: worst.cps <= 15 ? 'pass' : worst.cps <= 18 ? 'warn' : 'fail', value: round(worst.cps), limit: 15, scene: worst.index, message: `fastest line: ${worst.cps.toFixed(1)} characters per second`, hint: worst.cps > 15 ? `give "${worst.text.slice(0, 50)}" more time with "seconds" or "pause"` : undefined });
  out.push({ id: 'reading-time', level: brief.shown >= 1.4 ? 'pass' : brief.shown >= 1.1 ? 'warn' : 'fail', value: round(brief.shown), limit: 1.4, scene: brief.index, message: `the shortest line stays ${brief.shown.toFixed(1)} s`, hint: brief.shown < 1.4 ? `"${brief.text.slice(0, 50)}" disappears before it is understood` : undefined });
  const close = tl.beats.at(-1)!;
  const after = tl.duration - (close.write ? close.start + close.write : close.text ? (close.reveal.at(-1) ?? close.start) : close.end);
  out.push({ id: 'last-line-time', level: after >= 2 ? 'pass' : after >= 1.5 ? 'warn' : 'fail', value: round(after), limit: 2, message: `the last line has ${after.toFixed(1)} s to land`, hint: after < 2 ? 'add "pause" to the last scene' : undefined });

  const heard = tl.beats.filter((b) => b.spoken.length);
  if (heard.length) {
    const late = heard.find((b) => Math.abs(b.spoken[0]!.t0 - b.start) > 0.4 || b.spoken.some((w, i) => i > 0 && w.t0 < b.spoken[i - 1]!.t0 - 0.001) || b.spoken.at(-1)!.t1 > b.until + 0.05);
    out.push(late
      ? { id: 'subtitle-timing', level: 'fail', scene: late.index, message: `the words of "${late.say.slice(0, 40)}" do not match the voice`, hint: 'delete .cache/voice and render again' }
      : { id: 'subtitle-timing', level: 'pass', message: 'every spoken word has its time and none runs into the next scene' });
  }
  return out;
};

const round = (x: number) => Math.round(x * 100) / 100;
