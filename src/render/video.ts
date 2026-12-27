import { createHash } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, unlinkSync, utimesSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { HeadlessBrowser, VideoConfig } from './types.ts';
import type { Brand } from '../core/schema.ts';
import { findPicture, LAYERS, type Picture } from '../assets/library.ts';
import { beatsOfReel, layerKey } from '../core/beats.ts';
import type { ResolvedReel } from '../core/resolve.ts';
import type { Timeline } from '../core/timeline.ts';

const require = createRequire(import.meta.url);
type Renderer = typeof import('@remotion/renderer');
type Bundler = typeof import('@remotion/bundler');
let renderer: Renderer | null = null;
/** Loaded on demand: `plan`, `schema` and `templates` answer instantly without it. */
const R = (): Renderer => (renderer ??= require('@remotion/renderer') as Renderer);

export type GL = 'angle' | 'swangle' | 'egl' | 'vulkan' | 'angle-egl' | 'swiftshader';
export type StageOptions = { root: string; cache: string; gl: GL; browser: string | null; concurrency: number | null; log: (m: string) => void };

/** Full Chrome and the headless shell are driven differently; the file name tells them apart. */
export const chromeMode = (browser: string | null): 'headless-shell' | 'chrome-for-testing' => (browser && !/headless[-_]shell/i.test(browser) ? 'chrome-for-testing' : 'headless-shell');

/** Pictures named by the scenes, found once and kept by reference. */
export const picturesOf = async (reel: ResolvedReel, root: string): Promise<Record<string, Picture>> => {
  const refs = [...new Set(beatsOfReel(reel).flatMap((b) => (b.image ? [b.image] : [])))];
  const found = [
    ...refs.map(async (r) => [r, await findPicture(r, root, reel.base)] as const),
    ...[...new Set(reel.layers.map((l) => l.asset))].map(async (r) => [layerKey(r), await findPicture(r, root, reel.base, LAYERS)] as const),
  ];
  return Object.fromEntries(await Promise.all(found));
};

const filesIn = (dir: string): string[] =>
  existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesIn(path.join(dir, e.name)) : [path.join(dir, e.name)])).sort() : [];

/** Remotion prints its own notes about cgroups and memory; they are noise for an agent reading stderr. */
const quiet = async <T>(fn: () => Promise<T>): Promise<T> => {
  const w = console.warn;
  const l = console.log;
  const mute = /cgroup|memory|--memory|docker/i;
  console.warn = (...a: unknown[]) => (mute.test(String(a[0])) ? undefined : w(...a));
  console.log = (...a: unknown[]) => (mute.test(String(a[0])) ? undefined : process.stderr.write(`${a.join(' ')}\n`));
  try {
    return await fn();
  } finally {
    console.warn = w;
    console.log = l;
  }
};

/** One browser and one bundle for a whole batch. */
export class Stage {
  private url: string | null = null;
  private browser: HeadlessBrowser | null = null;
  hash = '';
  constructor(private o: StageOptions) {}

  /** Bundles src/film once per version of the code and fonts. */
  private async serve(): Promise<string> {
    if (this.url) return this.url;
    const h = createHash('sha256');
    for (const f of [...filesIn(path.join(this.o.root, 'src/film')), ...filesIn(path.join(this.o.root, 'src/core'))]) h.update(f.slice(this.o.root.length)).update(readFileSync(f));
    this.hash = h.digest('hex').slice(0, 12);
    const out = path.join(this.o.cache, `bundle-${this.hash}`);
    if (!existsSync(path.join(out, 'index.html'))) {
      this.o.log('building the film sets');
      // another batch may still be filming with an older version of the code: only forgotten bundles go
      for (const old of existsSync(this.o.cache) ? readdirSync(this.o.cache).filter((d) => d.startsWith('bundle-')) : []) {
        const dir = path.join(this.o.cache, old);
        if (Date.now() - statSync(dir).mtimeMs > 48 * 3600e3) this.discard(dir);
      }
      const { bundle } = require('@remotion/bundler') as Bundler;
      const tmp = `${out}.${process.pid}.tmp`;
      this.discard(tmp);
      const none = path.join(this.o.cache, 'no-public');
      mkdirSync(none, { recursive: true });
      await quiet(() => bundle({ entryPoint: path.join(this.o.root, 'src/film/index.ts'), rootDir: this.o.root, publicDir: none, outDir: tmp, onProgress: () => undefined }));
      if (existsSync(path.join(out, 'index.html'))) this.discard(tmp); // someone else finished first
      else renameSync(tmp, out);
    }
    this.link(path.join(out, 'public'));
    const now = new Date();
    utimesSync(out, now, now);
    return (this.url = out);
  }

  /** The library is linked, not copied, so a picture added a second ago is already there. Where links are not allowed it is copied. */
  private link(to: string): void {
    const from = path.join(this.o.root, 'assets');
    if (existsSync(to) && lstatSync(to).isSymbolicLink()) return;
    rmSync(to, { recursive: true, force: true });
    try {
      symlinkSync(from, to, process.platform === 'win32' ? 'junction' : 'dir');
    } catch {
      cpSync(from, to, { recursive: true });
    }
  }

  /** Never follows the link into the library. */
  private discard(dir: string): void {
    const p = path.join(dir, 'public');
    if (existsSync(p) && lstatSync(p).isSymbolicLink()) unlinkSync(p);
    rmSync(dir, { recursive: true, force: true });
  }

  /** Makes sure the bundle exists, so that `hash` identifies the code that draws. */
  async ready(): Promise<void> {
    await this.serve();
  }

  private common() {
    return { browserExecutable: this.o.browser, chromiumOptions: { gl: this.o.gl }, chromeMode: chromeMode(this.o.browser), logLevel: 'error' as const, timeoutInMilliseconds: 180000 };
  }

  private async open(): Promise<HeadlessBrowser> {
    if (!this.browser) {
      if (!this.o.browser) await quiet(() => R().ensureBrowser({ logLevel: 'error' }));
      this.browser = await quiet(() => R().openBrowser('chrome', this.common()));
    }
    return this.browser;
  }

  private async compose(props: Record<string, unknown>): Promise<{ serveUrl: string; composition: VideoConfig; puppeteerInstance: HeadlessBrowser }> {
    const serveUrl = await this.serve();
    const puppeteerInstance = await this.open();
    const composition = await quiet(() => R().selectComposition({ serveUrl, id: 'reel', inputProps: props, puppeteerInstance, ...this.common() }));
    return { serveUrl, composition, puppeteerInstance };
  }

  /** PNG frames for storyboards and QA. `mask` names the line each frame should show, alone, as red (set) or green (titles). */
  async stills(reel: ResolvedReel, timeline: Timeline, times: number[], opts: { scale: number; mask?: number[] }): Promise<Buffer[]> {
    const frames = times.map((t) => Math.max(0, Math.min(timeline.frames - 1, Math.round(t * timeline.fps))));
    const inputProps = { reel, timeline, scale: opts.scale, pictures: await picturesOf(reel, this.o.root), mask: opts.mask ? Object.fromEntries(frames.map((f, i) => [f, opts.mask![i]!])) : null };
    const c = await this.compose(inputProps);
    const out: Buffer[] = [];
    for (const frame of frames) {
      const { buffer } = await quiet(() => R().renderStill({ ...c, inputProps, frame, scale: opts.scale, imageFormat: 'png', output: null, ...this.common(), onBrowserLog: this.onLog }));
      out.push(buffer!);
    }
    return out;
  }

  private onLog = (l: { type: string; text: string }): void => {
    if (l.type === 'error') this.o.log(`browser: ${l.text.slice(0, 400)}`);
  };

  /** Renders the picture only. Sound is added later without touching the video stream. */
  async film(reel: ResolvedReel, timeline: Timeline, file: string, video: Brand['video'], draft: boolean, onProgress: (p: number) => void): Promise<void> {
    const scale = draft ? 0.5 : 1;
    const inputProps = { reel, timeline, scale, pictures: await picturesOf(reel, this.o.root), mask: null };
    const c = await this.compose(inputProps);
    mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file.replace(/\.mp4$/, '.part.mp4');
    let last = -1;
    await quiet(() =>
      R().renderMedia({
        ...c,
        inputProps,
        codec: 'h264',
        outputLocation: tmp,
        muted: true,
        scale,
        imageFormat: 'jpeg',
        jpegQuality: 95,
        crf: draft ? 26 : video.crf,
        x264Preset: draft ? 'veryfast' : video.preset,
        pixelFormat: 'yuv420p',
        colorSpace: 'bt709',
        concurrency: this.o.concurrency,
        encodingMaxRate: `${video.maxMbps}M`,
        encodingBufferSize: `${video.maxMbps * 2}M`,
        ...this.common(),
        onBrowserLog: this.onLog,
        onProgress: ({ progress }) => {
          const p = Math.floor(progress * 20);
          if (p !== last) onProgress((last = p) / 20);
        },
        // Meta asks for closed groups of pictures of 2-5 seconds
        ffmpegOverride: ({ args }) => {
          if (!args.includes('libx264')) return args;
          const at = args.length - 1;
          return [...args.slice(0, at), '-g', '60', '-keyint_min', '60', '-sc_threshold', '0', '-flags', '+cgop', '-profile:v', 'high', args[at]!];
        },
      }),
    );
    renameSync(tmp, file);
  }

  /** Slower and harder to break: software graphics and one frame at a time. */
  async safe(): Promise<void> {
    await this.close();
    this.o = { ...this.o, gl: 'swangle', concurrency: 1 };
  }

  async close(): Promise<void> {
    await this.browser?.close({ silent: true }).catch(() => undefined);
    this.browser = null;
  }
}
