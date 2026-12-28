import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { convolve, db, peak, rms, SR, stereo, wrap } from '../src/audio/dsp.ts';
import { renderFoley, soundClip } from '../src/audio/foley.ts';
import { mixReel, soundList } from '../src/audio/mix.ts';
import { renderScore } from '../src/audio/score.ts';
import { readWav, writeWav } from '../src/audio/wav.ts';
import { resolveReel } from '../src/core/resolve.ts';
import { BrandSchema, MOODS, type TemplateId } from '../src/core/schema.ts';
import { StorySchema, toReel } from '../src/core/story.ts';
import { FOLEY_IDS, TEMPLATE_META } from '../src/core/templates.ts';
import { buildTimeline } from '../src/core/timeline.ts';
import { mp4Layout } from '../src/qa/file.ts';
import { ffmpeg, loudness } from '../src/render/ffmpeg.ts';
import { exposeDurations, resample } from '../src/voice/piper.ts';
import { Speaker } from '../src/voice/speaker.ts';

const dir = mkdtempSync(path.join(os.tmpdir(), 'reels-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const brand = BrandSchema.parse(JSON.parse(readFileSync('config/brand.json', 'utf8')));
const make = (o: Record<string, unknown> = {}) => {
  const r = resolveReel(toReel(StorySchema.parse({ id: 'sonido', theme: 'satire', emotion: 'laughter', template: 'museum-label', hook: 'Hombre que está bien', scenes: ['Óleo sobre negación.'], close: 'Se ruega no preguntar.', ...o })), brand);
  return { reel: r, tl: buildTimeline(r, { seed: r.seed }) };
};

test('fast convolution matches the definition', () => {
  const x = Float32Array.from([1, 2, 3, 0, -1]);
  const h = Float32Array.from([0.5, 0, 0.25]);
  const y = convolve(x, h);
  const want = [0.5, 1, 1.75, 0.5, 0.25, 0, -0.25];
  want.forEach((v, i) => assert.ok(Math.abs(y[i]! - v) < 1e-6, `${i}: ${y[i]} vs ${v}`));
});

test('resampling keeps pitch and length', () => {
  const n = 22050;
  const x = Float32Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / n));
  const y = resample(x, n, SR);
  assert.ok(Math.abs(y.length - SR) < 3);
  let crossings = 0;
  for (let i = 1; i < y.length; i++) if (y[i - 1]! < 0 && y[i]! >= 0) crossings++;
  assert.ok(Math.abs(crossings - 440) <= 1);
});

test('all seven moods are clean, reproducible and go quiet before the last line', () => {
  const { tl } = make();
  for (const mood of MOODS) {
    const a = renderScore(mood, tl, 7);
    assert.ok(a.l.every(Number.isFinite), mood);
    assert.ok(peak(a) > 0.2 && peak(a) < 1, `${mood}: peak ${peak(a)}`);
    const close = tl.beats.at(-1)!;
    const before = rms(a, 1 * SR, (tl.beats.at(-2)!.end - 0.3) * SR);
    const hush = rms(a, (close.start - 0.22) * SR, close.start * SR - 2400);
    assert.ok(hush < before * db(-5), `${mood}: ${(20 * Math.log10(hush / before)).toFixed(1)} dB`);
    assert.ok(Math.abs(a.l.length - tl.duration * SR) < 2);
  }
  const again = renderScore('duet', tl, 7);
  assert.deepEqual(again.l.slice(5000, 5100), renderScore('duet', tl, 7).l.slice(5000, 5100));
});

test('a loop folds its tail back to the start', () => {
  const s = stereo(2);
  s.l[SR + 10] = 1;
  const w = wrap(s, 1);
  assert.equal(w.l.length, SR);
  assert.equal(w.l[10], 1);
});

test('the finished sound of a looping film has no seam and keeps its length', async () => {
  const { reel, tl } = make({ template: 'night-train', theme: 'nostalgia', loop: true });
  assert.ok(tl.loop);
  const mix = await mixReel(reel, tl, null, brand, { root: process.cwd(), work: dir });
  const { l, r } = readWav(mix.file);
  assert.equal(l.length, Math.round(tl.duration * SR));
  assert.ok(Math.abs(l[0]! - l.at(-1)!) < 0.02 && Math.abs(r[0]! - r.at(-1)!) < 0.02, `${l.at(-1)} → ${l[0]}, ${r.at(-1)} → ${r[0]}`);
  assert.ok(Math.abs(mix.loudness.integrated - brand.audio.lufs) < 1, `${mix.loudness.integrated}`);
});

test('foley of every set renders without silence or overload', () => {
  for (const template of Object.keys(TEMPLATE_META) as TemplateId[]) {
    const { reel, tl } = make({ template });
    const f = renderFoley(TEMPLATE_META[template].cues(tl, reel as never, reel.seed), tl);
    assert.ok(f.l.every(Number.isFinite), template);
    // some sets are only a quiet room; the others have something that happens in them
    const alone = TEMPLATE_META[template].cues(tl, reel as never, reel.seed).every((c) => c.bed);
    assert.ok(peak(f) > (alone ? 0.004 : 0.03) && peak(f) < 1, `${template}: ${peak(f)}`);
  }
});

test('every effect of the cupboard makes a sound', () => {
  for (const id of FOLEY_IDS) {
    const c = soundClip(id, 1.2, 2);
    assert.ok(c.l.every(Number.isFinite), id);
    assert.ok(peak(c) > 0.2 && peak(c) <= 1.001, `${id}: ${peak(c)}`);
  }
});

test('an ambience chosen in the story replaces the bed of the template; its own sounds are added', () => {
  const { reel, tl } = make({ audio: { ambience: 'rain', effects: false }, scenes: [{ text: 'Óleo sobre negación.', sound: { sound: 'knock', at: 0.5, volume: -12 } }] });
  const list = soundList(reel, tl);
  assert.deepEqual(list.filter((c) => c.bed).map((c) => c.sound), ['rain']);
  assert.deepEqual(list.filter((c) => !c.bed).map((c) => c.sound), ['knock']);
  assert.ok(Math.abs(list.at(-1)!.at - tl.beats[1]!.start - 0.5) < 1e-9);
  assert.equal(soundList(make({ audio: { ambience: false, effects: false } }).reel, tl).length, 0);
});

test('wav files survive a round trip', () => {
  const s = stereo(0.1);
  s.l[3] = 0.5;
  s.r[4] = -0.25;
  const f = path.join(dir, 'a.wav');
  writeWav(f, s);
  const r = readWav(f);
  assert.equal(r.l[3], 0.5);
  assert.equal(r.r[4], -0.25);
});

test('the voice model patch only appends bytes', () => {
  const m = Buffer.from([1, 2, 3]);
  const p = exposeDurations(m);
  assert.deepEqual([...p.subarray(0, 3)], [1, 2, 3]);
  assert.equal(p[3], (7 << 3) | 2);
  assert.ok(p.includes('/Ceil_output_0'));
});

test('MP4 layout: index position and edit lists', () => {
  const box = (type: string, body: Buffer) => {
    const h = Buffer.alloc(8);
    h.writeUInt32BE(8 + body.length);
    h.write(type, 4, 'latin1');
    return Buffer.concat([h, body]);
  };
  const f = path.join(dir, 'layout.mp4');
  writeFileSync(f, Buffer.concat([box('ftyp', Buffer.from('isom')), box('mdat', Buffer.alloc(50)), box('moov', box('trak', box('edts', box('elst', Buffer.alloc(8)))))]));
  assert.deepEqual(mp4Layout(f), { order: ['ftyp', 'mdat', 'moov'], editList: true });
  writeFileSync(f, Buffer.concat([box('ftyp', Buffer.from('isom')), box('moov', box('trak', Buffer.alloc(4))), box('mdat', Buffer.alloc(50))]));
  assert.deepEqual(mp4Layout(f), { order: ['ftyp', 'moov', 'mdat'], editList: false });
});

test('FFmpeg is reachable and measures loudness', async () => {
  const f = path.join(dir, 'tone.wav');
  await ffmpeg(['-v', 'error', '-f', 'lavfi', '-i', 'sine=f=1000:d=2', f]);
  const l = await loudness(f);
  assert.ok(l.integrated < -15 && l.integrated > -30, String(l.integrated));
});

test('the voice speaks from its own process, and its failures arrive as words', async () => {
  const s = new Speaker();
  try {
    await assert.rejects(s.say('/nowhere', 'nobody', 'Hola.', { rate: 1, pitch: 0 }), /voice "nobody" is not installed/);
    const cut = s.say('/nowhere', 'nobody', 'Hola.', { rate: 1, pitch: 0 });
    (s as unknown as { child: { kill(s: string): void } }).child.kill('SIGKILL');
    await assert.rejects(cut, /the voice engine stopped|is not installed/);
  } finally {
    s.close();
  }
});
