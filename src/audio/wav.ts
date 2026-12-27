import { readFileSync, writeFileSync } from 'node:fs';
import type { Stereo } from './dsp.ts';
import { SR } from './dsp.ts';

/** 32-bit float WAV: stems keep their headroom until FFmpeg mixes them. */
export const writeWav = (file: string, b: Stereo, rate = SR): void => {
  const n = b.l.length;
  const data = Buffer.alloc(44 + n * 8);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + n * 8, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(3, 20);
  data.writeUInt16LE(2, 22);
  data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate * 8, 28);
  data.writeUInt16LE(8, 32);
  data.writeUInt16LE(32, 34);
  data.write('data', 36);
  data.writeUInt32LE(n * 8, 40);
  const f = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    f[i * 2] = b.l[i]!;
    f[i * 2 + 1] = b.r[i]!;
  }
  Buffer.from(f.buffer).copy(data, 44);
  writeFileSync(file, data);
};

/** Reads the float WAVs written above (used by QA to inspect stems). */
export const readWav = (file: string): Stereo => {
  const d = readFileSync(file);
  let p = 12;
  while (p < d.length - 8) {
    const id = d.toString('ascii', p, p + 4);
    const size = d.readUInt32LE(p + 4);
    if (id === 'data') {
      const n = Math.floor(size / 8);
      const l = new Float32Array(n);
      const r = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        l[i] = d.readFloatLE(p + 8 + i * 8);
        r[i] = d.readFloatLE(p + 12 + i * 8);
      }
      return { l, r };
    }
    p += 8 + size + (size % 2);
  }
  throw new Error(`no audio data in ${file}`);
};
