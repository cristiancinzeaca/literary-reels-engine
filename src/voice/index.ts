import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { spokenText } from '../core/markup.ts';
import type { ResolvedReel } from '../core/resolve.ts';
import type { Brand, VoicePreset } from '../core/schema.ts';
import { beatsOfReel } from '../core/beats.ts';
import type { SpeechTake, SpokenWord, Timeline } from '../core/timeline.ts';
import { biquad, db, eachChannel, place, SR, stereo, tape, type Stereo } from '../audio/dsp.ts';
import { reverb } from '../audio/reverb.ts';
import { readWav, writeWav } from '../audio/wav.ts';
import { decodeAudio } from '../render/ffmpeg.ts';
import { Speaker } from './speaker.ts';

export type Narration = {
  takes: (SpeechTake | null)[];
  clips: ({ audio: Float32Array; preset: VoicePreset } | null)[];
};

/** Records every spoken line of a reel. Takes are cached, so a re-render says exactly the same thing. */
export const narrate = async (reel: ResolvedReel, brand: Brand, dirs: { root: string; cache: string }): Promise<Narration> => {
  const beats = beatsOfReel(reel);
  if (!reel.narrator) return { takes: beats.map(() => null), clips: beats.map(() => null) };
  const out: Narration = { takes: [], clips: [] };
  const cache = path.join(dirs.cache, 'voice');
  mkdirSync(cache, { recursive: true });
  const speaker = new Speaker();
  try {
    await record(reel, brand, dirs.root, cache, beats, speaker, out);
  } finally {
    speaker.close();
  }
  return out;
};

const record = async (reel: ResolvedReel, brand: Brand, root: string, cache: string, beats: ReturnType<typeof beatsOfReel>, speaker: Speaker, out: Narration): Promise<void> => {
  for (const [i, b] of beats.entries()) {
    const text = b.say ?? (reel.reads ? spokenText(b.text) : '');
    const name = b.voice ?? reel.narrator!;
    const preset = brand.voices[name];
    if (!preset) throw new Error(`voice preset "${name}" does not exist in config/brand.json (available: ${Object.keys(brand.voices).join(', ')})`);
    if (!text.trim()) {
      out.takes.push(null);
      out.clips.push(null);
      continue;
    }
    if (preset.engine === 'files') {
      const base = path.resolve(root, preset.model, reel.id, String(i + 1));
      const file = ['.wav', '.mp3', '.m4a', '.ogg', '.flac'].map((e) => base + e).find((f) => existsSync(f));
      if (!file) throw new Error(`missing recording ${path.relative(root, base)}.wav for the line "${text}"`);
      const rec = await fromRecording(file, text);
      out.takes.push(rec.take);
      out.clips.push({ audio: rec.audio, preset });
      continue;
    }
    const key = createHash('sha256').update(JSON.stringify(['v3', text, preset.model, preset.rate, preset.pitch, preset.speaker ?? 0, reel.seed])).digest('hex').slice(0, 20);
    const wav = path.join(cache, `${key}.wav`);
    const meta = path.join(cache, `${key}.json`);
    let audio: Float32Array;
    let take: SpeechTake;
    if (existsSync(wav) && existsSync(meta)) {
      audio = readWav(wav).l;
      take = JSON.parse(readFileSync(meta, 'utf8')) as SpeechTake;
    } else {
      ({ audio, take } = await speaker.say(path.join(root, 'voices'), preset.model, text, { rate: preset.rate, pitch: preset.pitch, speaker: preset.speaker }));
      writeWav(wav, { l: audio, r: audio });
      writeFileSync(meta, JSON.stringify(take));
    }
    out.takes.push(take);
    out.clips.push({ audio, preset });
  }
};

/** Your own reading. Word times come from the recording's energy and the syllables of each word. */
const fromRecording = async (file: string, text: string): Promise<{ audio: Float32Array; take: SpeechTake }> => {
  const { l, r } = await decodeAudio(file);
  const mono = l.map((v, i) => (v + r[i]!) / 2);
  const hop = Math.round(0.01 * SR);
  const e: number[] = [];
  for (let i = 0; i + hop <= mono.length; i += hop) {
    let s = 0;
    for (let k = 0; k < hop; k++) s += mono[i + k]! ** 2;
    e.push(Math.sqrt(s / hop));
  }
  const top = Math.max(...e, 1e-6);
  const loud = e.map((v) => v > top * 0.045);
  const a = Math.max(0, loud.indexOf(true) - 4);
  const z = Math.min(e.length, loud.lastIndexOf(true) + 12);
  if (z <= a) throw new Error(`${file} seems to be silent`);
  const audio = mono.slice(a * hop, z * hop);
  const voiced = loud.slice(a, z);
  const words = text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  const syll = words.map((w) => Math.max(1, (w.normalize('NFD').replace(/\p{M}/gu, '').match(/[aeiouy]+/gi) ?? []).length) + 0.35);
  const total = syll.reduce((x, y) => x + y, 0);
  const count = voiced.filter(Boolean).length;
  const timeAt = (u: number): number => {
    let need = u * count;
    for (let i = 0; i < voiced.length; i++) if (voiced[i] && need-- <= 0) return (i * hop) / SR;
    return audio.length / SR;
  };
  let acc = 0;
  const out: SpokenWord[] = words.map((w, i) => {
    const t0 = timeAt(acc / total);
    acc += syll[i]!;
    return { text: w.replace(/[.,;:!?¿¡…«»"—]/g, ''), t0, t1: timeAt(acc / total) };
  });
  return { audio, take: { duration: audio.length / SR, words: out } };
};

/** Feed-forward compressor with a soft knee: a narrator who never whispers under the music. */
const compress = (x: Float32Array, thr: number, ratio: number, attack: number, release: number): Float32Array => {
  const a = Math.exp(-1 / (attack * SR));
  const r = Math.exp(-1 / (release * SR));
  let e = 0;
  for (let i = 0; i < x.length; i++) {
    const v = Math.abs(x[i]!);
    e = v > e ? a * e + (1 - a) * v : r * e + (1 - r) * v;
    const over = 20 * Math.log10(e + 1e-9) - thr;
    const g = over <= -3 ? 0 : over >= 3 ? over * (1 - 1 / ratio) : ((over + 3) ** 2 / 12) * (1 - 1 / ratio);
    x[i] = x[i]! * db(-g);
  }
  return x;
};

/** The voice stem: every take cleaned, warmed, levelled, given its room, and placed on the timeline. */
export const voiceStem = (n: Narration, tl: Timeline): Stereo | null => {
  if (n.clips.every((c) => !c)) return null;
  const bus = stereo(tl.duration + 7);
  n.clips.forEach((c, i) => {
    if (!c) return;
    const x = c.audio.slice();
    biquad(x, 'hp', 70, 0.7);
    biquad(x, 'loshelf', 170, 0.7, 2.2);
    biquad(x, 'peak', 420, 1.0, -2.2);
    biquad(x, 'peak', 3300, 0.9, 2.0);
    biquad(x, 'hishelf', 8200, 0.7, -2.0);
    // same loudness for every take before compression
    let s = 0;
    let k = 0;
    for (const v of x) if (Math.abs(v) > 0.01) {
      s += v * v;
      k++;
    }
    const lvl = Math.sqrt(s / Math.max(1, k));
    const g = db(-19 + c.preset.gainDb) / (lvl || 1);
    for (let j = 0; j < x.length; j++) x[j]! *= g;
    if (c.preset.tremor > 0) {
      const k = c.preset.tremor;
      x.set(tape({ l: x, r: x.slice() }, 0.9 * k, 5.3, i).l);
      for (let j = 0; j < x.length; j++) x[j]! *= 1 - 0.16 * k * (0.5 + 0.5 * Math.sin((2 * Math.PI * 5.3 * j) / SR + 1.1));
    }
    compress(x, -22, 2.6, 0.006, 0.14);
    for (let j = 0; j < x.length; j++) x[j] = Math.tanh(x[j]! * 2.1) / 2.1 * 1.55;
    if (c.preset.space === 'telephone') {
      // what is left of a person after forty kilometres of copper
      for (const [k, f, q, g] of [['hp', 330, 0.8, 0], ['hp', 330, 0.7, 0], ['lp', 2900, 0.8, 0], ['lp', 3100, 0.7, 0], ['peak', 1550, 1.1, 6]] as const) biquad(x, k, f, q, g);
      let top = 1e-6;
      for (const v of x) top = Math.max(top, Math.abs(v));
      for (let j = 0; j < x.length; j++) x[j] = (Math.tanh((x[j]! / top) * 2.6) / Math.tanh(2.6)) * 0.42;
    }
    const dry: Stereo = { l: x, r: x.slice() };
    const wet = c.preset.space === 'cathedral' ? reverb(dry, 'cathedral', 0.36, 1, 210) : c.preset.space === 'room' ? reverb(dry, 'room', 0.15, 1, 200) : c.preset.space === 'telephone' ? reverb(dry, 'close', 0.05, 1, 300) : reverb(dry, 'close', 0.10, 1, 240);
    eachChannel(wet, (y) => {
      const f = Math.min(y.length, Math.round(0.05 * SR));
      for (let j = 0; j < f; j++) y[y.length - 1 - j]! *= j / f;
    });
    place(bus, wet, tl.beats[i]!.start);
  });
  const end = Math.round(tl.duration * SR);
  const cut = { l: bus.l.slice(0, end), r: bus.r.slice(0, end) };
  if (tl.loop) for (let i = end; i < bus.l.length; i++) {
    cut.l[(i - end) % end]! += bus.l[i]!;
    cut.r[(i - end) % end]! += bus.r[i]!;
  }
  return cut;
};
