import { closeSync, openSync, readSync, statSync } from 'node:fs';
import type { Brand } from '../core/schema.ts';
import type { Timeline } from '../core/timeline.ts';
import { readWav } from '../audio/wav.ts';
import { rms, SR, type Stereo } from '../audio/dsp.ts';
import { ffmpeg, loudness, probe } from '../render/ffmpeg.ts';
import type { Mix } from '../audio/mix.ts';
import type { Check } from './types.ts';

/** Top-level boxes of an MP4 plus whether any track carries an edit list. */
export const mp4Layout = (file: string): { order: string[]; editList: boolean } => {
  const fd = openSync(file, 'r');
  try {
    const size = statSync(file).size;
    const order: string[] = [];
    let editList = false;
    const head = Buffer.alloc(16);
    for (let p = 0; p + 8 <= size; ) {
      readSync(fd, head, 0, 16, p);
      let len = head.readUInt32BE(0);
      const type = head.toString('latin1', 4, 8);
      if (len === 1) len = Number(head.readBigUInt64BE(8));
      if (len === 0) len = size - p;
      if (len < 8) break;
      order.push(type);
      if (type === 'moov') {
        const b = Buffer.alloc(len);
        readSync(fd, b, 0, len, p);
        editList = b.includes('elst');
      }
      p += len;
    }
    return { order, editList };
  } finally {
    closeSync(fd);
  }
};

/** The first two frames, or the last two. Counted from the end: without edit lists the picture may start a little after zero. */
const framesGray = async (file: string, at: 'start' | 'end'): Promise<Buffer[]> => {
  const raw = (await ffmpeg(['-v', 'error', ...(at === 'end' ? ['-sseof', '-0.5'] : []), '-i', file, ...(at === 'start' ? ['-frames:v', '2'] : []), '-vf', 'scale=108:192:flags=area,format=gray', '-f', 'rawvideo', '-'])).stdout;
  const size = 108 * 192;
  const n = Math.floor(raw.length / size);
  return Array.from({ length: n }, (_, i) => raw.subarray(i * size, (i + 1) * size)).slice(-2);
};
const mad = (a: Buffer, b: Buffer): number => {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += Math.abs(a[i]! - b[i]!);
  return n ? s / n : 99;
};

export type FileExpectations = { width: number; height: number; tl?: Timeline; brand: Brand; mix?: Mix; maxSeconds?: number };

/** Everything that can only be known once the file exists. */
export const checkFile = async (file: string, e: FileExpectations): Promise<Check[]> => {
  const out: Check[] = [];
  const add = (id: string, ok: boolean | 'warn', message: string, extra: Partial<Check> = {}) => out.push({ id, level: ok === 'warn' ? 'warn' : ok ? 'pass' : 'fail', message, ...extra });
  const p = await probe(file);
  const v = p.streams.find((s) => s.codec_type === 'video');
  const a = p.streams.find((s) => s.codec_type === 'audio');
  if (!v) return [{ id: 'video-stream', level: 'fail', message: 'the file has no video' }];
  const dur = Number(p.format.duration);
  const frames = Number(v.nb_frames ?? 0);

  add('resolution', v.width === e.width && v.height === e.height, `${v.width}x${v.height}`, { limit: `${e.width}x${e.height}` });
  add('frame-rate', v.r_frame_rate === '30/1' && v.avg_frame_rate === '30/1', `${v.avg_frame_rate} fps, constant`, { limit: '30/1' });
  add('video-codec', v.codec_name === 'h264' && v.pix_fmt === 'yuv420p', `${v.codec_name} ${v.profile}, ${v.pix_fmt}, ${v.color_space ?? 'untagged'}`);
  const vd = frames / 30;
  const max = e.maxSeconds ?? 25;
  add('length', vd >= 11.99 && vd <= max + 0.01 && (!e.tl || Math.abs(frames - e.tl.frames) <= 1), `${vd.toFixed(2)} s (${frames} frames)`, { limit: `12-${max} s` });
  if (!a) add('audio-stream', false, 'the file has no audio');
  else {
    add('audio-codec', a.codec_name === 'aac' && a.sample_rate === '48000' && a.channels === 2, `${a.codec_name} ${a.sample_rate} Hz, ${a.channels} channels, ${Math.round(Number(a.bit_rate ?? 0) / 1000)} kb/s`);
    add('audio-length', Math.abs(dur - vd) < 0.12, `audio and video end within ${Math.abs(dur - vd).toFixed(2)} s`);
  }
  const mbps = Number(p.format.bit_rate ?? 0) / 1e6;
  const mb = Number(p.format.size) / 1048576;
  add('bitrate', mbps <= 25 && mb <= 300, `${mbps.toFixed(1)} Mb/s, ${mb.toFixed(1)} MB`, { limit: '25 Mb/s, 300 MB' });
  const layout = mp4Layout(file);
  add('fast-start', layout.order.indexOf('moov') >= 0 && layout.order.indexOf('moov') < layout.order.indexOf('mdat'), 'index at the front of the file');
  add('edit-list', !layout.editList, layout.editList ? 'the file contains an edit list, which Instagram rejects' : 'no edit lists');

  // one look at every frame: decoding errors, black, frozen, empty or silent stretches
  const seen = await ffmpeg([
    '-err_detect', 'explode', '-i', file,
    '-filter_complex', `[0:v]scale=108:192:flags=area,blackdetect=d=0.3:pix_th=0.055:pic_th=0.995,freezedetect=n=-62dB:d=1.2,signalstats,metadata=print:file=-[v]${a ? ';[0:a]silencedetect=n=-52dB:d=3[a]' : ''}`,
    '-map', '[v]', '-f', 'null', '-', ...(a ? ['-map', '[a]', '-f', 'null', '-'] : []),
  ]).then((r) => ({ ...r, broken: '' }), (err: Error) => ({ stdout: Buffer.alloc(0), stderr: '', broken: err.message }));
  const log = seen.stderr;
  const damage = seen.broken || /(error while decoding|corrupt|invalid data|concealing|missing picture)[^\n]*/i.exec(log)?.[0] || '';
  add('decoding', !damage, damage ? damage.split('\n').slice(-2).join(' ').slice(0, 200) : 'every frame decodes without errors', { hint: damage ? 'render it again with --fresh' : undefined });
  if (damage) return out;
  const stats = seen.stdout.toString();
  const all = (key: string) => [...stats.matchAll(new RegExp(`lavfi\\.signalstats\\.${key}=([\\d.]+)`, 'g'))].map((m) => Number(m[1]));
  const [low, high, dif] = [all('YLOW'), all('YHIGH'), all('YDIF')];
  add('frame-count', Math.abs(low.length - frames) <= 1, `${low.length} frames decoded of ${frames}`);
  const black = [...log.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
  const opening = black.find(([s]) => s < 0.1);
  add('opening', !opening || opening[1] < 0.4, opening ? `black until ${opening[1].toFixed(2)} s` : 'there is a picture from the first frame');
  const hole = black.filter(([s, z]) => z - s > 2.5);
  add('black-frames', hole.length ? 'warn' : true, hole.length ? `black for ${(hole[0]![1] - hole[0]![0]).toFixed(1)} s` : 'no unintended black');
  // an empty frame is one flat tone that is not a fade to black
  const empty = low.findIndex((v, i) => high[i]! - v < 3 && v > 24);
  add('blank-frames', empty < 0, empty < 0 ? 'no empty frames' : `frame ${empty} is a single flat colour`, { hint: empty < 0 ? undefined : 'render it again with --fresh' });
  // a held breath is part of telling a story; a picture that stays dead for long is a slide, or a fault
  const holds = [...log.matchAll(/freeze_start: ([\d.]+)(?:(?:(?!freeze_start)[\s\S])*?freeze_duration: ([\d.]+))?/g)].map((m) => ({ at: Number(m[1]), long: m[2] ? Number(m[2]) : dur - Number(m[1]) }));
  const hold = holds.sort((x, y) => y.long - x.long)[0];
  add('frozen-frames', !hold || hold.long <= 2.5 ? true : hold.long <= 5 ? 'warn' : false, hold ? `the picture holds still for ${hold.long.toFixed(1)} s at ${hold.at.toFixed(1)} s` : 'the picture never freezes', {
    limit: '2.5 s', hint: !hold || hold.long <= 2.5 ? undefined : hold.long <= 5 ? 'an overlay, a moving camera or a shorter pause would keep it alive' : 'render it again with --fresh; if it happens again, give the scene less time',
  });
  const quiet = [...log.matchAll(/silence_duration: ([\d.]+)/g)].map((m) => Number(m[1]));
  if (a) add('silence', quiet.length ? 'warn' : true, quiet.length ? `${Math.max(...quiet).toFixed(1)} s of silence` : 'no dead air');
  const first = dif.slice(1, 61);
  const motion = first.reduce((s, x) => s + x, 0) / Math.max(1, first.length);
  add('opening-motion', motion > 0.22 ? true : 'warn', `average change ${motion.toFixed(2)} in the first two seconds`, { hint: motion > 0.22 ? undefined : 'the opening is almost a still image' });

  if (a) {
    const l = await loudness(file);
    const off = Math.abs(l.integrated - e.brand.audio.lufs);
    add('loudness', off <= 1 ? true : off <= 2.5 ? 'warn' : false, `${l.integrated.toFixed(1)} LUFS`, { limit: `${e.brand.audio.lufs} ±1` });
    add('true-peak', l.truePeak <= -0.8 ? true : l.truePeak <= 0 ? 'warn' : false, `${l.truePeak.toFixed(1)} dBTP`, { limit: '-0.8 dBTP' });
  }

  if (e.tl?.loop) {
    const [first, second] = await framesGray(file, 'start');
    const [before, last] = await framesGray(file, 'end');
    const jump = mad(first!, last!);
    // what moves fast at the seam may also change fast across it
    const pace = Math.max(mad(first!, second!), mad(before!, last!));
    const limit = Math.max(4, 1 + pace * 1.6);
    add('loop-picture', jump < limit ? true : jump < limit + 5 ? 'warn' : false, `last and first frame differ by ${jump.toFixed(1)} of 255; their neighbours, by ${pace.toFixed(1)}`, { limit: Math.round(limit * 10) / 10 });
  }
  if (e.mix) {
    const mix = readWav(e.mix.file);
    if (e.tl?.loop) {
      const n = mix.l.length;
      const step = Math.max(Math.abs(mix.l[0]! - mix.l[n - 1]!), Math.abs(mix.r[0]! - mix.r[n - 1]!));
      add('loop-sound', step < 0.06 ? true : 'warn', `step of ${step.toFixed(3)} at the loop point`, { limit: 0.06 });
    }
    if (e.mix.voice && e.tl) {
      const voice = readWav(e.mix.voice);
      const bed = readWav(e.mix.bed);
      const worst = Math.min(...e.tl.beats.filter((b) => b.spoken.length).map((b) => ratioDb(voice, bed, b.spoken[0]!.t0, b.spoken.at(-1)!.t1)));
      add('voice-clarity', worst >= 9 ? true : worst >= 6 ? 'warn' : false, `the narrator is at least ${worst.toFixed(1)} dB above music and foley`, { limit: '9 dB', hint: worst >= 9 ? undefined : 'lower audio.music.volume in the story or raise audio.duckDb in config/brand.json' });
    }
  }
  return out;
};

const ratioDb = (a: Stereo, b: Stereo, t0: number, t1: number): number => 20 * Math.log10((rms(a, t0 * SR, t1 * SR) + 1e-7) / (rms(b, t0 * SR, t1 * SR) + 1e-7));
