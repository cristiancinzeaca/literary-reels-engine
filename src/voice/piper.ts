import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { SpeechTake, SpokenWord } from '../core/timeline.ts';
import { SR } from '../audio/dsp.ts';
import { sentences, type Sentence } from './normalize-es.ts';

/*
 * Piper (VITS) voices, run locally with ONNX Runtime. No Python and no network.
 *
 * Subtitles need to know when each word is said. The model computes that internally (the length of
 * every phoneme) but does not return it. ONNX files are protocol buffers, and protobuf merges repeated
 * messages, so appending a few bytes is enough to declare that tensor as a second output.
 */
const DURATIONS = '/Ceil_output_0';
const HOP = 256;

const varint = (n: number): number[] => {
  const o: number[] = [];
  while (n > 127) {
    o.push((n & 127) | 128);
    n >>>= 7;
  }
  o.push(n);
  return o;
};
const field = (id: number, bytes: number[]): number[] => [...varint((id << 3) | 2), ...varint(bytes.length), ...bytes];

/** ModelProto.graph(7).output(12) = ValueInfoProto{ name(1), type(2).tensor_type(1).elem_type(1)=FLOAT } */
export const exposeDurations = (model: Buffer): Buffer => {
  const name = [...Buffer.from(DURATIONS)];
  return Buffer.concat([model, Buffer.from(field(7, field(12, [...field(1, name), ...field(2, field(1, [8, 1]))])))]);
};

type Ort = typeof import('onnxruntime-node');
type Phonemizer = { set_voice(v: string): void; synthesize_ipa(t: string): { ipa: string } };
type Config = { audio: { sample_rate: number }; espeak: { voice: string }; phoneme_id_map: Record<string, number[]>; num_speakers?: number };

export class PiperVoice {
  private constructor(
    private ort: Ort,
    private session: import('onnxruntime-node').InferenceSession,
    private espeak: Phonemizer,
    private cfg: Config,
    private timed: boolean,
  ) {}

  static async load(dir: string, model: string): Promise<PiperVoice> {
    const file = path.join(dir, `${model}.onnx`);
    if (!existsSync(file) || !existsSync(`${file}.json`)) throw new Error(`voice "${model}" is not installed. Run: npm run setup`);
    let ort: Ort;
    let init: () => Promise<{ eSpeakNGWorker: new () => Phonemizer }>;
    try {
      ort = ((m) => (m as { default?: Ort }).default ?? m)(await import('onnxruntime-node')) as Ort;
      // @ts-expect-error the package ships no types
      init = (await import('@echogarden/espeak-ng-emscripten')).default;
    } catch (e) {
      throw new Error(`the voice engine is not installed (optional dependencies): ${(e as Error).message}`);
    }
    const cfg = JSON.parse(readFileSync(`${file}.json`, 'utf8')) as Config;
    const raw = readFileSync(file);
    const options = { graphOptimizationLevel: 'all' as const, logSeverityLevel: 3 as const };
    let session: import('onnxruntime-node').InferenceSession;
    let timed = true;
    try {
      session = await ort.InferenceSession.create(exposeDurations(raw), options);
    } catch {
      // unusual export: speech still works, word times are then estimated
      session = await ort.InferenceSession.create(raw, options);
      timed = false;
    }
    const espeak = new (await init()).eSpeakNGWorker();
    espeak.set_voice(cfg.espeak.voice);
    return new PiperVoice(ort, session, espeak, cfg, timed);
  }

  private ipa(text: string): string[] {
    return this.espeak.synthesize_ipa(text).ipa.replace(/_/g, '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  }

  /** Phonemes of one sentence, remembering which written word each one belongs to. */
  private phonemes(s: Sentence): { chars: string[]; owner: number[]; words: string[] } {
    const chars: string[] = [];
    const owner: number[] = [];
    const words: string[] = [];
    s.clauses.forEach((c, ci) => {
      const groups = this.ipa(c.words.join(' '));
      const base = words.length;
      words.push(...c.words);
      // usually one group per word; numbers expand to several
      let map: number[];
      if (groups.length === c.words.length) map = groups.map((_, i) => i);
      else {
        const counts = c.words.map((w) => Math.max(1, this.ipa(w).length));
        const sum = counts.reduce((a, b) => a + b, 0);
        map = groups.map((_, i) => {
          let k = ((i + 0.5) / groups.length) * sum;
          let j = 0;
          while (j < counts.length - 1 && k > counts[j]!) k -= counts[j++]!;
          return j;
        });
      }
      groups.forEach((g, gi) => {
        for (const ch of g.normalize('NFD')) {
          chars.push(ch);
          owner.push(base + map[gi]!);
        }
        if (gi < groups.length - 1) {
          chars.push(' ');
          owner.push(-1);
        }
      });
      if (c.mark) {
        chars.push(c.mark);
        owner.push(-1);
      }
      if (ci < s.clauses.length - 1) {
        chars.push(' ');
        owner.push(-1);
      }
    });
    return { chars, owner, words };
  }

  private async infer(ids: number[], length: number, speaker: number | undefined): Promise<{ audio: Float32Array; durations: Float32Array | null }> {
    const { ort } = this;
    const feeds: Record<string, import('onnxruntime-node').Tensor> = {
      input: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
      scales: new ort.Tensor('float32', Float32Array.from([0.58, length, 0.72]), [3]),
    };
    if (this.session.inputNames.includes('sid')) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([BigInt(speaker ?? 0)]), [1]);
    const out = await this.session.run(feeds);
    return { audio: out[this.session.outputNames[0]!]!.data as Float32Array, durations: this.timed ? (out[DURATIONS]!.data as Float32Array) : null };
  }

  /**
   * Speaks one beat. Pitch is changed by resampling (with the pace compensated), which also makes
   * the chest bigger or smaller, so a deeper voice sounds like a larger person and not like a slow tape.
   */
  async speak(text: string, opts: { rate: number; pitch: number; speaker?: number; takes?: number }): Promise<{ audio: Float32Array; take: SpeechTake }> {
    const ratio = Math.pow(2, opts.pitch / 12);
    const inRate = this.cfg.audio.sample_rate * ratio;
    const length = ratio / opts.rate;
    const map = this.cfg.phoneme_id_map;
    const pieces: Float32Array[] = [];
    const words: SpokenWord[] = [];
    let t = 0;
    const list = sentences(text);
    for (const [si, s] of list.entries()) {
      const { chars, owner, words: written } = this.phonemes(s);
      const ids = [...map['^']!, ...map['_']!];
      const own = ids.map(() => -1);
      chars.forEach((c, i) => {
        const id = map[c];
        if (!id) return;
        ids.push(...id, ...map['_']!);
        own.push(...id.map(() => owner[i]!), owner[i]!);
      });
      ids.push(...map['$']!);
      own.push(-1);

      // the model improvises its rhythm; of several takes keep the most typical one
      const takes: { audio: Float32Array; durations: Float32Array | null }[] = [];
      for (let k = 0; k < (opts.takes ?? 5); k++) takes.push(await this.infer(ids, length, opts.speaker));
      const dist = (a: Float32Array | null, b: Float32Array | null) => (a && b ? a.reduce((d, v, i) => d + Math.abs(v - b[i]!), 0) : 0);
      const best = takes.map((x) => ({ x, d: takes.reduce((d, y) => d + dist(x.durations, y.durations), 0) })).sort((a, b) => a.d - b.d)[0]!.x;

      const n = best.audio.length;
      const at: number[] = [0];
      if (best.durations) for (const d of best.durations) at.push(at[at.length - 1]! + d * HOP);
      else for (let i = 0; i < own.length; i++) at.push(((i + 1) / own.length) * n);
      const firstOwned = own.findIndex((o) => o >= 0);
      const lastOwned = own.length - 1 - [...own].reverse().findIndex((o) => o >= 0);
      const from = Math.max(0, at[firstOwned]! - Math.round(0.05 * inRate));
      const to = Math.min(n, at[lastOwned + 1]! + Math.round(0.11 * inRate));
      const cut = best.audio.slice(from, to);
      const fi = Math.round(0.008 * inRate);
      const fo = Math.round(0.05 * inRate);
      for (let i = 0; i < fi; i++) cut[i]! *= i / fi;
      for (let i = 0; i < fo; i++) cut[cut.length - 1 - i]! *= i / fo;
      written.forEach((w, wi) => {
        const a = own.indexOf(wi);
        if (a < 0) return;
        const z = own.lastIndexOf(wi);
        words.push({ text: w, t0: t + (at[a]! - from) / inRate, t1: t + (at[z + 1]! - from) / inRate });
      });
      pieces.push(cut);
      t += cut.length / inRate;
      if (si < list.length - 1) {
        const gap = Math.round(0.34 * inRate);
        pieces.push(new Float32Array(gap));
        t += gap / inRate;
      }
    }
    const total = pieces.reduce((s, p) => s + p.length, 0);
    const flat = new Float32Array(total);
    let o = 0;
    for (const p of pieces) {
      flat.set(p, o);
      o += p.length;
    }
    return { audio: resample(flat, inRate, SR), take: { duration: total / inRate, words } };
  }
}

/** Windowed-sinc resampler (32 taps), enough for speech going up to 48 kHz. */
export const resample = (x: Float32Array, from: number, to: number): Float32Array => {
  const ratio = from / to;
  const n = Math.floor(x.length / ratio);
  const out = new Float32Array(n);
  const H = 16;
  const cut = Math.min(1, 1 / ratio) * 0.96;
  for (let i = 0; i < n; i++) {
    const p = i * ratio;
    const k = Math.floor(p);
    let s = 0;
    let g = 0;
    for (let j = k - H + 1; j <= k + H; j++) {
      const d = p - j;
      const w = 0.5 + 0.5 * Math.cos((Math.PI * d) / H);
      const a = Math.PI * d * cut;
      const h = (Math.abs(a) < 1e-6 ? 1 : Math.sin(a) / a) * w;
      g += h;
      s += (x[j < 0 ? 0 : j >= x.length ? x.length - 1 : j] ?? 0) * h;
    }
    out[i] = s / g;
  }
  return out;
};
