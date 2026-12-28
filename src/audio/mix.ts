import path from 'node:path';
import { locate } from '../assets/library.ts';
import { beatsOfReel } from '../core/beats.ts';
import type { ResolvedReel } from '../core/resolve.ts';
import type { Brand, Reel } from '../core/schema.ts';
import { AMBIENCE_DB, TEMPLATE_META, type Cue } from '../core/templates.ts';
import { smoothstep } from '../core/math.ts';
import type { Timeline } from '../core/timeline.ts';
import { decodeAudio, ffmpeg, loudness, type Loudness } from '../render/ffmpeg.ts';
import { db, scale, SR, stereo, type Stereo } from './dsp.ts';
import { isOurs, renderFoley } from './foley.ts';
import { renderScore } from './score.ts';
import { readWav, writeWav } from './wav.ts';

export type Mix = { file: string; bed: string; voice: string | null; loudness: Loudness };

/** Your own track: trimmed or looped to length, with the same silence before the last line. */
const userTrack = async (dirs: { root: string; base?: string }, music: { file?: string; from?: number }, tl: Timeline): Promise<Stereo> => {
  const { file } = locate(music.file!, dirs.root, dirs.base, ['music']);
  const src = await decodeAudio(file, music.from ? ['-ss', String(music.from)] : []);
  if (src.l.length < SR) throw new Error(`${music.file} is too short or has no audio after ${music.from ?? 0} s`);
  const n = Math.round(tl.duration * SR);
  const x = Math.round(1.2 * SR);
  const out = stereo(tl.duration);
  const pick = (ch: Float32Array, i: number): number => {
    // loop the source with a crossfade if it is shorter than the reel
    const len = src.l.length;
    if (i < len) return ch[i]!;
    const p = len - x;
    return ch[(i - len) % p]! ?? 0;
  };
  for (let i = 0; i < n; i++) {
    out.l[i] = pick(src.l, i);
    out.r[i] = pick(src.r, i);
  }
  const prev = tl.beats[tl.beats.length - 2]!;
  const close = tl.beats[tl.beats.length - 1]!;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const hush = 1 - 0.86 * smoothstep(prev.end + 0.1, prev.end + 0.6, t) * (1 - smoothstep(close.end + 0.05, close.end + 0.7, t));
    const edge = smoothstep(0, tl.loop ? 0.05 : 0.02, t) * (1 - smoothstep(tl.duration - (tl.loop ? 0.35 : 1.1), tl.duration, t));
    out.l[i]! *= hush * edge;
    out.r[i]! *= hush * edge;
  }
  return out;
};

/**
 * Every sound of the film on one list: the place, the noises of the set and what the author asked for
 * scene by scene. An ambience chosen in the story replaces the one the template would use.
 */
export const soundList = (reel: ResolvedReel, tl: Timeline): Cue[] => {
  const effects = reel.foley === false ? 0 : reel.foley === true ? 1 : reel.foley;
  const own = TEMPLATE_META[reel.template].cues(tl, reel as unknown as Reel, reel.seed);
  const beds: Cue[] = reel.ambience === false ? [] : reel.ambience ? [{ sound: reel.ambience, at: 0, dur: tl.duration, db: AMBIENCE_DB[reel.ambience], bed: true }] : own.filter((c) => c.bed);
  const noises = effects > 0 ? own.filter((c) => !c.bed).map((c) => ({ ...c, db: (c.db ?? -18) + 20 * Math.log10(effects) })) : [];
  const asked = beatsOfReel(reel).flatMap((b, i) => b.sounds.map((s): Cue => ({ sound: s.sound, at: tl.beats[i]!.start + s.at, db: s.volume, pan: s.pan, dur: s.seconds, seed: i })));
  return [...beds.map((c) => ({ ...c, db: (c.db ?? -30) + reel.ambienceDb })), ...noises, ...asked];
};

/** The last `lead` samples, and then everything. */
const led = (x: Float32Array, lead: number): Float32Array => {
  if (!lead) return x;
  const out = new Float32Array(lead + x.length);
  out.set(x.subarray(x.length - lead));
  out.set(x, lead);
  return out;
};

/**
 * Builds the stems, then lets FFmpeg mix them: the narrator keys a side-chain that lowers music
 * and foley, and two measured passes bring the result to the target loudness and true peak.
 */
export const mixReel = async (reel: ResolvedReel, tl: Timeline, voice: Stereo | null, brand: Brand, dirs: { root: string; work: string }, ceiling = brand.audio.truePeakDb): Promise<Mix> => {
  const f = (n: string) => path.join(dirs.work, n);
  const a = brand.audio;
  const silent = stereo(tl.duration);

  const music = !reel.music ? silent : reel.music.file ? await userTrack({ root: dirs.root, base: reel.base }, reel.music, tl) : renderScore(reel.music.mood, tl, reel.seed);
  writeWav(f('music.wav'), music);
  const cues = soundList(reel, tl);
  const files = new Map<string, Stereo>();
  for (const c of cues) if (!isOurs(c.sound) && !files.has(c.sound)) files.set(c.sound, await decodeAudio(locate(c.sound, dirs.root, reel.base, ['sound', 'music']).file));
  writeWav(f('foley.wav'), cues.length ? renderFoley(cues, tl, files) : silent);
  writeWav(f('voice.wav'), voice ?? silent);

  // the score sits at a known distance below the narrator, whatever instruments it uses
  const ml = reel.music ? (await loudness(f('music.wav'))).integrated : -99;
  const wanted = voice ? -25.5 : -22;
  const mg = ml > -70 ? wanted - ml + a.musicDb + (reel.music ? reel.music.gainDb : 0) : 0;
  const fg = a.foleyDb;

  // the key runs 90 ms early, so the music is already out of the way when the voice arrives
  const ratio = Math.min(20, 1 / Math.max(0.05, 1 - a.duckDb / 21));
  const duck = (depth: number) => `sidechaincompress=threshold=0.0112:ratio=${Math.min(20, 1 + (ratio - 1) * depth).toFixed(3)}:attack=45:release=520:knee=5:detection=rms`;
  /*
   * One stem in, one stem out, and the sums are made here. Builds of FFmpeg disagree about everything that joins
   * two inputs: some lower the level, some refuse the layout, and 6.0 waits for ever when a graph feeds two files.
   */
  const wav = ['-c:a', 'pcm_f32le', '-ar', '48000'];
  const under = async (stem: string, gain: number, depth: number): Promise<Stereo> => {
    if (!voice) return scale(readWav(f(`${stem}.wav`)), db(gain));
    const out = f(`${stem}-ducked.wav`);
    await ffmpeg(['-v', 'error', '-i', f(`${stem}.wav`), '-i', f('voice.wav'), '-filter_complex', `[0:a]volume=${gain.toFixed(2)}dB[s];[1:a]atrim=start=0.09,asetpts=N/SR/TB,apad=pad_len=${Math.round(0.09 * SR)}[key];[s][key]${duck(depth)}[o]`, '-map', '[o]', ...wav, out]);
    return readWav(out);
  };
  const n = Math.round(tl.duration * SR);
  const sum = (...stems: Stereo[]): Stereo => {
    const out = { l: new Float32Array(n), r: new Float32Array(n) };
    for (const s of stems) for (let i = 0; i < Math.min(n, s.l.length); i++) {
      out.l[i]! += s.l[i]!;
      out.r[i]! += s.r[i]!;
    }
    return out;
  };
  const bed = sum(await under('music', mg, 1), await under('foley', fg, 0.35));
  writeWav(f('bed.wav'), bed);
  // compressors and filters need a moment to settle; a film that loops gives them its own ending, so that the seam is not heard
  const lead = tl.loop ? Math.min(n, 2 * SR) : 0;
  const all = voice ? sum(bed, voice) : bed;
  writeWav(f('sum.wav'), { l: led(all.l, lead), r: led(all.r, lead) });
  await ffmpeg(['-v', 'error', '-i', f('sum.wav'), '-af', 'highpass=f=28,acompressor=threshold=-15dB:ratio=1.6:attack=18:release=240:knee=6', ...wav, f('premix.wav')]);

  // measure, correct, measure again: transients (a match, a typewriter) can hide several dB
  let gain = 0;
  let got = await loudness(f('premix.wav'));
  gain = a.lufs - got.integrated;
  const limit = db(ceiling - 0.35);
  for (let pass = 0; pass < 3; pass++) {
    await ffmpeg(['-v', 'error', '-i', f('premix.wav'), '-af', `volume=${gain.toFixed(2)}dB,aresample=192000,alimiter=limit=${limit.toFixed(4)}:attack=3:release=70:level=disabled,aresample=48000,atrim=start_sample=${lead}:end_sample=${lead + n},asetpts=N/SR/TB`, '-c:a', 'pcm_f32le', f('mix.wav')]);
    got = await loudness(f('mix.wav'));
    const miss = a.lufs - got.integrated;
    if (Math.abs(miss) < 0.35) break;
    gain += miss * 0.95;
  }
  return { file: f('mix.wav'), bed: f('bed.wav'), voice: voice ? f('voice.wav') : null, loudness: got };
};
