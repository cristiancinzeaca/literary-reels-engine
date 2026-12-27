import { spawn } from 'node:child_process';

/** Read when needed, so that .env has already been loaded. */
export const ffmpegPath = (): string => process.env.FFMPEG_PATH || 'ffmpeg';
export const ffprobePath = (): string => process.env.FFPROBE_PATH || ffmpegPath().replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1');

export class FfmpegError extends Error {}

/** No single pass over a film of a minute and a half comes near this. */
const PATIENCE = 12 * 60_000;

const exec = (bin: string, args: string[], input?: Buffer): Promise<{ stdout: Buffer; stderr: string }> =>
  new Promise((ok, fail) => {
    const p = spawn(bin, args, { stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'], windowsHide: true });
    const out: Buffer[] = [];
    let err = '';
    let late = false;
    const watch = setTimeout(() => {
      late = true;
      p.kill('SIGKILL');
    }, PATIENCE);
    p.stdout!.on('data', (d: Buffer) => out.push(d));
    p.stderr!.on('data', (d: Buffer) => {
      err += d.toString();
      if (err.length > 400000) err = err.slice(-200000);
    });
    p.on('error', (e: NodeJS.ErrnoException) => {
      clearTimeout(watch);
      fail(new FfmpegError(e.code === 'ENOENT' ? `${bin} was not found. Install FFmpeg or set FFMPEG_PATH.` : e.message));
    });
    p.on('close', (code) => {
      clearTimeout(watch);
      if (late) return fail(new FfmpegError(`${bin} did not finish in ${PATIENCE / 60_000} minutes and was stopped. Another build may help: set FFMPEG_PATH`));
      return code === 0 ? ok({ stdout: Buffer.concat(out), stderr: err }) : fail(new FfmpegError(`${bin} failed (${code}): ${err.trim().split('\n').slice(-6).join('\n')}`));
    });
    if (input) {
      p.stdin!.on('error', () => undefined);
      p.stdin!.end(input);
    }
  });

export const ffmpeg = (args: string[], input?: Buffer) => exec(ffmpegPath(), ['-hide_banner', '-nostdin', '-y', ...args].filter((a) => !(input && a === '-nostdin')), input);

export type Probe = {
  format: { duration: string; size: string; bit_rate?: string; format_name: string };
  streams: { codec_type: string; codec_name: string; profile?: string; width?: number; height?: number; pix_fmt?: string; r_frame_rate?: string; avg_frame_rate?: string; nb_frames?: string; color_space?: string; color_range?: string; sample_rate?: string; channels?: number; bit_rate?: string; has_b_frames?: number; field_order?: string }[];
};

export const probe = async (file: string): Promise<Probe> =>
  JSON.parse((await exec(ffprobePath(), ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file])).stdout.toString()) as Probe;

/** Decodes any audio to 48 kHz stereo float. */
export const decodeAudio = async (file: string, extra: string[] = []): Promise<{ l: Float32Array; r: Float32Array }> => {
  const { stdout } = await exec(ffmpegPath(), ['-hide_banner', '-nostdin', '-v', 'error', ...extra, '-i', file, '-vn', '-ac', '2', '-ar', '48000', '-f', 'f32le', '-']);
  const f = new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.byteLength - (stdout.byteLength % 8)));
  const n = f.length / 2;
  const l = new Float32Array(n);
  const r = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    l[i] = f[i * 2]!;
    r[i] = f[i * 2 + 1]!;
  }
  return { l, r };
};

export type Loudness = { integrated: number; truePeak: number; range: number };

/** EBU R128 measurement of any file with audio. */
export const loudness = async (file: string): Promise<Loudness> => {
  const { stderr } = await ffmpeg(['-i', file, '-vn', '-af', 'ebur128=peak=true:framelog=verbose', '-f', 'null', '-']);
  const tail = stderr.slice(stderr.lastIndexOf('Summary:'));
  const num = (re: RegExp) => {
    const m = re.exec(tail);
    return m ? (m[1] === '-inf' ? -99 : Number(m[1])) : NaN;
  };
  return { integrated: num(/I:\s+(-?[\d.]+|-inf) LUFS/), truePeak: num(/Peak:\s+(-?[\d.]+|-inf) dBFS/), range: num(/LRA:\s+(-?[\d.]+) LU/) };
};
