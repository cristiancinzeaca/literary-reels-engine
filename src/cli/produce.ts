import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { checkFonts } from '../assets/fonts.ts';
import { AssetError, locate } from '../assets/library.ts';
import { isOurs } from '../audio/foley.ts';
import { mixReel, soundList, type Mix } from '../audio/mix.ts';
import { writeWav } from '../audio/wav.ts';
import { beatsOfReel } from '../core/beats.ts';
import { plainText } from '../core/markup.ts';
import { resolveReel, type ResolvedReel } from '../core/resolve.ts';
import type { Brand, Reel, Story, TemplateId } from '../core/schema.ts';
import { TEMPLATE_META } from '../core/templates.ts';
import { toReel } from '../core/story.ts';
import { buildTimeline, TimelineError, type Timeline } from '../core/timeline.ts';
import { checkFile } from '../qa/file.ts';
import { checkText, checkTiming } from '../qa/text.ts';
import { summarise, type Check, type Level, type Report } from '../qa/types.ts';
import { checkFrames, momentsOf } from '../qa/visual.ts';
import { deliver, type Delivery } from '../render/deliver.ts';
import { ffmpeg, loudness } from '../render/ffmpeg.ts';
import { picturesOf, type Stage } from '../render/video.ts';
import { narrate, voiceStem, type Narration } from '../voice/index.ts';

export type Shop = { root: string; cache: string; out: string; brand: Brand; stage: Stage; log: (m: string) => void };
/** A story and the folder its relative paths start from. */
export type Job = { story: Story; base: string; source: string };
export type Plan = { reel: ResolvedReel; timeline: Timeline; narration: Narration; checks: Check[] };
/** What the automatic correction may move: never the words. */
export type Tuning = { boost: number; textScale: number; seed: number; patience: Record<number, number>; music: number };
export const NO_TUNING: Tuning = { boost: 0, textScale: 1, seed: 0, patience: {}, music: 0 };

/** Sixty films a month would fill a small disk: what can be made again does not stay for ever. Finished films are never touched. */
export const tidy = (cache: string, now = Date.now()): void => {
  for (const [folder, days] of [['work', 2], ['film', 30], ['voice', 180]] as const) {
    const dir = path.join(cache, folder);
    for (const f of existsSync(dir) ? readdirSync(dir) : []) {
      try {
        if (now - statSync(path.join(dir, f)).mtimeMs > days * 86400e3) rmSync(path.join(dir, f), { recursive: true, force: true });
      } catch {
        /* another batch was faster */
      }
    }
  }
};
const workOf = (shop: Shop, id: string): string => {
  const dir = path.join(shop.cache, 'work', `${id}-${process.pid}`);
  mkdirSync(dir, { recursive: true });
  return dir;
};
const clear = (dir: string): void => rmSync(dir, { recursive: true, force: true });

const tuned = (story: Story, base: string, t: Tuning): Reel => {
  const reel = toReel(story, base);
  const beats = [reel.hook, ...reel.body, reel.close];
  for (const [i, extra] of Object.entries(t.patience)) beats[Number(i)]!.pause += extra;
  if (t.music && reel.music !== false) reel.music = { ...(reel.music ?? {}), gainDb: (reel.music?.gainDb ?? 0) + t.music };
  return reel;
};

/** Everything that can be decided without drawing: template, mood, pictures, voice takes, timing. */
export const planReel = async (job: Job, shop: Shop, used: readonly TemplateId[], o: { voice?: boolean; template?: TemplateId; tuning?: Tuning } = {}): Promise<Plan> => {
  const t = o.tuning ?? NO_TUNING;
  const input = tuned(job.story, job.base, t);
  if (o.template) input.template = o.template;
  if (o.voice === false) input.voice = false;
  const reel = resolveReel(input, shop.brand, used);
  reel.seed = (reel.seed + t.seed * 7919) % 100000;
  reel.boost = t.boost;
  reel.textScale *= t.textScale;
  const checks = [...checkText(reel), checkFonts(shop.root)];
  try {
    await picturesOf(reel, shop.root);
    for (const b of beatsOfReel(reel)) for (const c of b.sounds) if (!isOurs(c.sound) && /[:/.]/.test(c.sound)) locate(c.sound, shop.root, reel.base, ['sound', 'music']);
    if (reel.music && reel.music.file) locate(reel.music.file, shop.root, reel.base, ['music']);
    checks.push({ id: 'assets', level: 'pass', message: 'every picture and sound was found' });
  } catch (e) {
    if (!(e instanceof AssetError)) throw e;
    checks.push({ id: 'assets', level: 'fail', message: e.message, hint: e.hint });
  }
  const narration = await narrate(reel, shop.brand, { root: shop.root, cache: shop.cache });
  // an unseen line still needs time to be read when there is no narrator
  const takes = narration.takes.map((x, i) => {
    const b = beatsOfReel(reel)[i]!;
    if (x || b.text || !b.say) return x;
    const words = b.say.split(/\s+/);
    return { duration: 0.36 * words.length + 0.3, words: words.map((text, k) => ({ text, t0: k * 0.36, t1: k * 0.36 + 0.32 })) };
  });
  const timeline = buildTimeline(reel, { takes, seed: reel.seed });
  return { reel, timeline, narration, checks: [...checks, ...checkTiming(reel, timeline)] };
};

export type Artistic = { judgedBy: null; note: string; questions: string[] };
export type Correction = { check: string; change: string };
export type Result = {
  id: string;
  title: string;
  template: TemplateId | null;
  theme: string;
  /** pass and warn are delivered in ready/, fail in rejected/. */
  status: Level;
  seconds: number | null;
  loop: boolean;
  narrated: boolean;
  music: string | null;
  files: (Delivery & { report: string; story: string }) | null;
  /** Meta asks for its AI label when a realistic voice or picture is synthetic. */
  aiLabel: { needed: boolean; why: string } | null;
  corrections: Correction[];
  technical: Report;
  artistic: Artistic;
  tookSeconds: number;
  error?: string;
};

/** The machine measures. Whether the film is good is for somebody with a heart, or at least with eyes. */
const ARTISTIC: Artistic = {
  judgedBy: null,
  note: 'Technical checks do not say whether the film is good. Look at the cover and the storyboard, listen once, answer these questions and record the verdict with `npm run review`.',
  questions: [
    'Would you keep watching after the first two seconds, without sound?',
    'Does each line change what the previous one meant?',
    'Does the last line surprise, and is it left unexplained?',
    'Is there a concrete object, person or gesture, or only ideas?',
    'Does the voice, if there is one, sound right for this character?',
    'Could another account have published it? If so, why publish it?',
  ],
};

export type ProduceOptions = { force: boolean; draft: boolean; frames: boolean; voice: boolean; fresh: boolean; template?: TemplateId; fix: boolean };

const r2 = (x: number) => Math.round(x * 100) / 100;

/** Answers a failed measurement with a small change. Returns null when only a person can help. */
const correct = (checks: Check[], t: Tuning, plan: Plan): { tuning: Tuning; done: Correction[] } | null => {
  const next: Tuning = { ...t, patience: { ...t.patience } };
  const done: Correction[] = [];
  for (const c of checks.filter((x) => x.level === 'fail')) {
    if (c.id === 'contrast' || c.id === 'signature') {
      if (t.boost < 2) {
        next.boost = t.boost + 1;
        done.push({ check: c.id, change: `words pressed harder into the picture (step ${next.boost})` });
      } else if (t.seed < 2) {
        next.seed = t.seed + 1;
        done.push({ check: c.id, change: 'another light (new seed)' });
      }
    } else if (c.id === 'text-visible' && t.seed < 2) {
      next.seed = t.seed + 1;
      done.push({ check: c.id, change: 'another take of the same scene (new seed)' });
    } else if ((c.id === 'safe-area' || c.id === 'text-overflow') && t.textScale > 0.8) {
      next.textScale = t.textScale * 0.92;
      done.push({ check: c.id, change: `text at ${Math.round(next.textScale * 100)} % of its size` });
    } else if ((c.id === 'reading-speed' || c.id === 'reading-time') && c.scene !== undefined && c.scene >= 0 && plan.timeline.duration + 0.7 < plan.reel.maxSeconds) {
      next.patience[c.scene] = (next.patience[c.scene] ?? 0) + 0.7;
      done.push({ check: c.id, change: `0.7 s more for scene ${c.scene}` });
    } else if (c.id === 'last-line-time' && plan.timeline.duration + 0.6 < plan.reel.maxSeconds) {
      const last = plan.timeline.beats.length - 1;
      next.patience[last] = (next.patience[last] ?? 0) + 0.6;
      done.push({ check: c.id, change: '0.6 s more after the last line' });
    } else if (c.id === 'voice-clarity' && t.music > -9) {
      next.music = t.music - 4;
      done.push({ check: c.id, change: 'music 4 dB lower' });
    }
  }
  return done.length ? { tuning: next, done } : null;
};

/** One story from JSON to finished, checked, delivered film. */
export const produce = async (job: Job, shop: Shop, used: TemplateId[], o: ProduceOptions, extra: Check[] = []): Promise<Result> => {
  const { story } = job;
  const t0 = Date.now();
  const say = (m: string) => shop.log(`[${story.id}] ${m}`);
  const corrections: Correction[] = [];
  const done = (x: Partial<Result> & { technical: Report }): Result => ({
    id: story.id, title: story.title ?? story.id, template: story.template ?? null, theme: story.theme, status: x.technical.status, seconds: null, loop: false, narrated: false, music: null,
    files: null, aiLabel: null, corrections, artistic: ARTISTIC, tookSeconds: Math.round((Date.now() - t0) / 100) / 10, ...x,
  });

  // ---- decide, and look at the still frames until they pass or there is nothing left to try
  let tuning = NO_TUNING;
  let plan: Plan;
  let checks: Check[];
  for (let round = 0; ; round++) {
    try {
      plan = await planReel(job, shop, used, { voice: o.voice, template: o.template, tuning });
    } catch (e) {
      const err = e as Error;
      return done({ technical: summarise([...extra, { id: e instanceof TimelineError ? 'duration' : 'plan', level: 'fail', message: err.message, hint: e instanceof TimelineError ? e.hint : undefined }]), error: err.message });
    }
    if (round === 0) say(`${plan.reel.template}, ${plan.timeline.duration.toFixed(1)} s${plan.timeline.loop ? ', looping' : ''}${plan.reel.narrator ? `, voice "${plan.reel.narrator}"` : ', no voice'}${plan.reel.music ? `, ${plan.reel.music.file ?? plan.reel.music.mood}` : ', no music'}`);
    checks = [...extra, ...plan.checks];
    const broken = checks.some((c) => c.level === 'fail');
    if (o.frames && (!broken || o.force)) {
      say('checking legibility');
      checks.push(...(await checkFrames(shop.stage, plan.reel, plan.timeline)));
    }
    if (!checks.some((c) => c.level === 'fail')) break;
    const fix = o.fix && round < 5 ? correct(checks, tuning, plan) : null;
    if (!fix) break;
    tuning = fix.tuning;
    corrections.push(...fix.done);
    say(`correcting: ${fix.done.map((d) => `${d.check} → ${d.change}`).join('; ')}`);
  }
  const { reel, timeline: tl } = plan;
  used.push(reel.template);
  const synthetic = plan.narration.clips.some((c) => c?.preset.engine === 'piper');
  const photo = TEMPLATE_META[reel.template].images === 'required' && reel.template !== 'engraving';
  const aiLabel = synthetic || photo
    ? { needed: true, why: [synthetic ? 'the voice is synthetic' : '', photo ? 'the pictures look like photographs and were made with a computer' : ''].filter(Boolean).join('; ') }
    : { needed: false, why: 'no synthetic voice, and the picture is plainly a drawing' };
  const base = { template: reel.template, title: reel.title, seconds: r2(tl.duration), loop: tl.loop, narrated: reel.narrator !== null, music: reel.music ? (reel.music.file ?? reel.music.mood) : null, aiLabel };
  if (checks.some((c) => c.level === 'fail') && !o.force) {
    const result = done({ ...base, technical: summarise(checks), error: 'not filmed: the checks before filming failed' });
    writeReport(shop, job, result, plan, true);
    return result;
  }

  // ---- sound
  const work = workOf(shop, reel.id);
  say('sound: voice, score, ambience, effects, mix');
  let ceiling = shop.brand.audio.truePeakDb;
  const mixDown = (r: ResolvedReel): Promise<Mix> => mixReel(r, tl, voiceStem(plan.narration, tl), shop.brand, { root: shop.root, work }, ceiling);
  let mix = await mixDown(reel);

  // ---- picture. It only depends on what is drawn, so a new mix never films again
  await shop.stage.ready();
  const video = shop.brand.video;
  const drawn = { ...reel, base: 0, music: 0, ambience: 0, ambienceDb: 0, foley: 0, post: 0, voice: 0, date: 0, output: 0, title: 0, emotion: 0, theme: 0, style: 0, narrator: 0 };
  const key = createHash('sha256').update(JSON.stringify([shop.stage.hash, await picturesOf(reel, shop.root), drawn, tl, o.draft ? 'draft' : video])).digest('hex').slice(0, 16);
  const film = path.join(shop.cache, 'film', `${reel.id}-${key}.mp4`);
  if (!existsSync(film) || o.fresh) {
    say(`filming ${tl.frames} frames${o.draft ? ' (draft)' : ''}`);
    try {
      await shop.stage.film(reel, tl, film, video, o.draft, (p) => say(`filming ${Math.round(p * 100)} %`));
    } catch (e) {
      // a crash of the browser is usually about graphics or memory: once more, slower and in software
      say(`the browser failed (${(e as Error).message.split('\n')[0]!.slice(0, 160)}); trying again in safe mode`);
      corrections.push({ check: 'render', change: 'filmed again with software graphics, one frame at a time' });
      await shop.stage.safe();
      await shop.stage.film(reel, tl, film, video, o.draft, (p) => say(`filming ${Math.round(p * 100)} %`));
    }
    for (const old of readdirSync(path.dirname(film))) if (old.startsWith(`${reel.id}-`) && old !== path.basename(film) && /^[0-9a-f]{16}\.mp4$/.test(old.slice(reel.id.length + 1))) rmSync(path.join(path.dirname(film), old));
  } else {
    say('picture unchanged, reusing it');
    utimesSync(film, new Date(), new Date());
  }

  // ---- join, measure, and turn the music down if it covers the voice
  const name = reel.output;
  const stagingDir = path.join(work, 'delivery');
  rmSync(stagingDir, { recursive: true, force: true });
  mkdirSync(stagingDir, { recursive: true });
  let files: Delivery;
  let final: Check[];
  for (let round = 0; ; round++) {
    files = await deliver(reel, tl, film, mix.file, stagingDir, name);
    // AAC draws the wave again, a little higher in places: what counts is the peak of the finished file
    for (let k = 0; k < 2; k++) {
      const over = (await loudness(files.video)).truePeak - shop.brand.audio.truePeakDb;
      if (over <= 0.5) break;
      ceiling -= over - 0.3;
      say(`peaks ${(shop.brand.audio.truePeakDb - ceiling).toFixed(1)} dB lower, so that they survive AAC`);
      mix = await mixDown(reel);
      files = await deliver(reel, tl, film, mix.file, stagingDir, name);
    }
    say('checking the finished file');
    final = await checkFile(files.video, { width: o.draft ? 540 : 1080, height: o.draft ? 960 : 1920, tl, brand: shop.brand, mix, maxSeconds: reel.maxSeconds });
    const muffled = final.some((c) => c.id === 'voice-clarity' && c.level === 'fail');
    if (!muffled || !o.fix || round >= 2 || !reel.music) break;
    reel.music.gainDb -= 4;
    corrections.push({ check: 'voice-clarity', change: 'music 4 dB lower' });
    mix = await mixDown(reel);
  }
  const technical = summarise([...checks, ...final]);
  const result = done({ ...base, technical });
  const placed = place(shop, name, stagingDir, files, technical.status === 'fail');
  result.files = { ...placed, ...writeReport(shop, job, result, plan, technical.status === 'fail') };
  clear(work);
  return result;
};

/** ready/<name>/ or rejected/<name>/. A film lives in one of them, never in both. */
const place = (shop: Shop, name: string, from: string, files: Delivery, failed: boolean): Delivery => {
  const [to, other] = failed ? ['rejected', 'ready'] : ['ready', 'rejected'];
  const dir = path.join(shop.out, to!, name);
  rmSync(path.join(shop.out, other!, name), { recursive: true, force: true });
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(path.dirname(dir), { recursive: true });
  try {
    renameSync(from, dir);
  } catch {
    // another disk: copy instead
    mkdirSync(dir, { recursive: true });
    for (const f of readdirSync(from)) copyFileSync(path.join(from, f), path.join(dir, f));
  }
  return Object.fromEntries(Object.entries(files).map(([k, v]) => [k, path.join(dir, path.basename(v))])) as Delivery;
};

const writeReport = (shop: Shop, job: Job, result: Result, plan: Plan, failed: boolean): { report: string; story: string } => {
  const { reel, timeline: tl } = plan;
  const dir = path.join(shop.out, failed ? 'rejected' : 'ready', reel.output);
  mkdirSync(dir, { recursive: true });
  const report = path.join(dir, `${reel.output}.report.json`);
  const story = path.join(dir, `${reel.output}.story.json`);
  const { artistic, technical, corrections, files: _files, ...head } = result;
  writeFileSync(report, `${JSON.stringify({
    ...head,
    renderedAt: new Date().toISOString(),
    technical: { ...technical, corrections },
    artistic,
    decisions: { template: reel.template, seed: reel.seed, narrator: reel.narrator, music: result.music, ambience: soundList(reel, tl).find((c) => c.bed)?.sound ?? null, textScale: r2(reel.textScale), boost: reel.boost },
    timeline: tl.beats.map((b) => ({ scene: b.index, role: b.role, text: plainText(b.text), heard: b.say, from: r2(b.start), readyBy: r2(b.end), until: r2(b.until) })),
  }, null, 2)}\n`);
  writeFileSync(story, `${JSON.stringify(job.story, null, 2)}\n`);
  return { report, story };
};

/** A contact sheet: the first frame, the moment each scene can be read, and the signature. Seconds instead of minutes. */
export const storyboard = async (plan: Plan, shop: Shop, file: string): Promise<{ file: string; times: number[] }> => {
  const { reel, timeline: tl } = plan;
  const moments = momentsOf(tl, reel.template);
  const times = [0, ...tl.beats.map((b, i) => moments[i] ?? (b.start + b.until) / 2), tl.signature ? Math.min(tl.duration - (tl.loop ? 0.8 : 0.3), tl.signature.in + 1.4) : tl.duration - 0.3];
  const shots = await shop.stage.stills(reel, tl, times, { scale: 0.5 });
  const dir = workOf(shop, reel.id);
  const names = shots.map((b, i) => {
    const f = path.join(dir, `shot-${i}.png`);
    writeFileSync(f, b);
    return f;
  });
  mkdirSync(path.dirname(file), { recursive: true });
  // at most five across: a phone or an agent has to be able to read them
  const cols = Math.min(5, names.length);
  const cells = names.map((_, i) => `${(i % cols) * 552}_${Math.floor(i / cols) * 972}`).join('|');
  await ffmpeg(['-v', 'error', ...names.flatMap((n) => ['-i', n]), '-filter_complex', `${names.map((_, i) => `[${i}:v]pad=552:972:6:6:0x101010[p${i}]`).join(';')};${names.map((_, i) => `[p${i}]`).join('')}xstack=inputs=${names.length}:layout=${cells}:fill=0x101010[o]`, '-map', '[o]', '-frames:v', '1', '-q:v', '3', file]);
  clear(dir);
  return { file, times: times.map(r2) };
};

/** Voice only, or the whole mix, for judging a reading before filming anything. */
export const audition = async (plan: Plan, shop: Shop, file: string, full: boolean): Promise<void> => {
  const work = workOf(shop, plan.reel.id);
  mkdirSync(path.dirname(file), { recursive: true });
  const v = voiceStem(plan.narration, plan.timeline);
  if (full || !v) copyFileSync((await mixReel(plan.reel, plan.timeline, v, shop.brand, { root: shop.root, work })).file, file);
  else writeWav(file, v);
  clear(work);
};
