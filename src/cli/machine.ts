import { execFile } from 'node:child_process';
import { accessSync, chmodSync, constants, createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { createBrotliDecompress } from 'node:zlib';
import { checkFonts } from '../assets/fonts.ts';
import type { Brand } from '../core/schema.ts';
import type { Check } from '../qa/types.ts';
import { ffmpegPath, ffprobePath } from '../render/ffmpeg.ts';
import { chromeMode, type GL } from '../render/video.ts';

const run = promisify(execFile);
const require = createRequire(import.meta.url);
const NEEDED_FILTERS = ['sidechaincompress', 'alimiter', 'acompressor', 'ebur128', 'blackdetect', 'freezedetect', 'signalstats', 'xstack'];

const usable = (f: string): boolean => {
  try {
    accessSync(f, constants.X_OK);
    return statSync(f).isFile();
  } catch {
    return false;
  }
};

// ------------------------------------------------------------------ browser

const managedShell = (root: string): boolean => {
  // Remotion writes VERSION last, so a folder without it is an unfinished download
  const dir = path.join(root, 'node_modules/.remotion/chrome-headless-shell');
  return existsSync(dir) && readdirSync(dir, { recursive: true }).some((f) => path.basename(String(f)) === 'VERSION');
};

/** Chrome or Chromium already on the computer. */
export const systemBrowsers = (): string[] => {
  const named = process.platform === 'win32'
    ? [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean).flatMap((d) => [path.join(d!, 'Google/Chrome/Application/chrome.exe'), path.join(d!, 'Chromium/Application/chrome.exe'), path.join(d!, 'Microsoft/Edge/Application/msedge.exe')])
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium']
      : (process.env.PATH ?? '').split(':').flatMap((d) => ['chrome-headless-shell', 'google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser', 'chrome'].map((n) => path.join(d, n))).concat(['/opt/google/chrome/chrome', '/usr/lib/chromium/chromium']);
  const cached = [path.join(os.homedir(), '.cache/ms-playwright'), process.env.PLAYWRIGHT_BROWSERS_PATH ?? '', path.join(os.homedir(), '.cache/puppeteer')]
    .filter((d) => d && existsSync(d))
    .flatMap((d) => readdirSync(d, { recursive: true }).map(String).filter((f) => /(^|[\\/])(chrome-headless-shell|headless_shell|chrome)(\.exe)?$/.test(f)).map((f) => path.join(d, f)));
  return [...new Set([...named, ...cached])].filter(usable);
};

/** REELS_BROWSER wins; then the shell Remotion downloads (null); then whatever is installed. */
export const findBrowser = (root: string): string | null => {
  const b = process.env.REELS_BROWSER;
  if (b && existsSync(b)) return b;
  if (managedShell(root)) return null;
  return systemBrowsers()[0] ?? null;
};

/** Opens the browser and asks for what the films need: WebGL2 with floating point targets. */
export const probeGraphics = async (browser: string | null, backends: GL[] = ['angle', 'swangle', 'egl', 'angle-egl', 'swiftshader']): Promise<{ gl: GL; renderer: string } | { gl: null; why: string }> => {
  const { openBrowser } = require('@remotion/renderer') as typeof import('@remotion/renderer');
  const ask = `(() => { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return 'none'; const d = g.getExtension('WEBGL_debug_renderer_info'); return (g.getExtension('EXT_color_buffer_float') || g.getExtension('EXT_color_buffer_half_float')) ? 'ok:' + (d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'unknown') : 'none'; })()`;
  let why = 'no backend answered';
  for (const gl of backends) {
    let b: Awaited<ReturnType<typeof openBrowser>> | null = null;
    try {
      b = await openBrowser('chrome', { browserExecutable: browser, chromeMode: chromeMode(browser), chromiumOptions: { gl }, logLevel: 'error' });
      const page = await b.newPage({ context: () => null, logLevel: 'error', indent: false, pageIndex: 0, onBrowserLog: null, onLog: () => undefined } as never);
      const handle = (await page.mainFrame().evaluateHandle(ask as never)) as unknown as { _remoteObject?: { value?: string } };
      const said = handle._remoteObject?.value ?? 'none';
      if (said.startsWith('ok:')) return { gl, renderer: said.slice(3) };
      why = 'the browser opens but offers no WebGL2';
    } catch (e) {
      why = (e as Error).message.split('\n')[0]!.slice(0, 200);
    } finally {
      await b?.close({ silent: true }).catch(() => undefined);
    }
  }
  return { gl: null, why };
};

// ------------------------------------------------------------------ ffmpeg

const ffmpegReport = async (bin: string, probe: string): Promise<{ ok: boolean; version: string; missing: string[] }> => {
  try {
    const v = (await run(bin, ['-hide_banner', '-version'])).stdout.split('\n')[0]!.replace(/ Copyright.*/, '');
    await run(probe, ['-version']);
    const [filters, encoders] = await Promise.all([run(bin, ['-hide_banner', '-filters'], { maxBuffer: 1 << 24 }), run(bin, ['-hide_banner', '-encoders'], { maxBuffer: 1 << 24 })]);
    const missing = [...NEEDED_FILTERS.filter((f) => !filters.stdout.includes(` ${f} `)), ...['libx264', 'aac'].filter((e) => !encoders.stdout.includes(` ${e} `))];
    return { ok: missing.length === 0, version: v, missing };
  } catch (e) {
    return { ok: false, version: '', missing: [(e as Error).message.split('\n')[0]!.slice(0, 120)] };
  }
};

// ------------------------------------------------------------------ doctor

export const doctor = async (root: string, brand: Brand, browser: string | null, deep: boolean): Promise<Check[]> => {
  const out: Check[] = [];
  const add = (id: string, level: Check['level'], message: string, hint?: string) => out.push({ id, level, message, hint });
  const [major = 0, minor = 0] = process.versions.node.split('.').map(Number);
  const recent = major > 20 || (major === 20 && minor >= 12);
  add('node', recent ? 'pass' : 'fail', `Node ${process.versions.node}`, recent ? undefined : 'install Node 22: ./install.sh does it without root');
  const f = await ffmpegReport(ffmpegPath(), ffprobePath());
  add('ffmpeg', f.ok ? 'pass' : 'fail', f.ok ? f.version : f.version ? `${f.version} lacks ${f.missing.join(', ')}` : `FFmpeg does not answer: ${f.missing[0]}`, f.ok ? undefined : 'npm run setup installs a complete build inside the project, without root');
  const b = browser ?? findBrowser(root);
  const have = b !== null || managedShell(root);
  add('browser', have ? 'pass' : 'fail', b ? b : have ? 'Chrome Headless Shell, managed by Remotion' : 'no browser found', have ? undefined : 'npm run setup');
  if (have && deep) {
    const g = await probeGraphics(b, process.env.REELS_GL ? [process.env.REELS_GL as GL] : undefined);
    add('graphics', g.gl ? 'pass' : 'fail', g.gl ? `WebGL2 through "${g.gl}": ${g.renderer}` : `the films cannot be drawn: ${g.why}`, g.gl ? undefined : 'try --gl swangle, or another browser with REELS_BROWSER in .env');
  }
  const models = [...new Set(Object.values(brand.voices).filter((v) => v.engine === 'piper').map((v) => v.model))];
  const lost = models.filter((m) => !existsSync(path.join(root, 'voices', `${m}.onnx`)));
  add('voices', lost.length ? 'warn' : 'pass', lost.length ? `missing: ${lost.join(', ')}` : models.join(', ') || 'recordings only', lost.length ? 'npm run setup. Films without voice do not need it' : undefined);
  try {
    require.resolve('onnxruntime-node');
    require.resolve('@echogarden/espeak-ng-emscripten/package.json');
    add('voice-engine', 'pass', 'ONNX Runtime and eSpeak NG are installed');
  } catch {
    add('voice-engine', 'warn', 'the optional voice packages are not installed', 'npm install --include=optional. Films without voice do not need them');
  }
  const fonts = checkFonts(root);
  add(fonts.id, fonts.level, fonts.message, fonts.hint);
  const free = await freeGb(root);
  add('machine', os.totalmem() > 3.5 * 1024 ** 3 && (free === null || free > 3) ? 'pass' : 'warn', `${os.cpus().length} threads, ${(os.totalmem() / 1024 ** 3).toFixed(1)} GB of memory${free === null ? '' : `, ${free.toFixed(0)} GB free on disk`}, ${process.platform} ${process.arch}`);
  try {
    const probe = path.join(root, '.cache/.write-test');
    mkdirSync(path.dirname(probe), { recursive: true });
    writeFileSync(probe, 'ok');
    rmSync(probe);
    add('folder', 'pass', 'the project folder can be written');
  } catch {
    add('folder', 'fail', 'the project folder is read-only', 'move it to a folder of yours, for example ~/literary-reels');
  }
  add('author', brand.author ? 'pass' : 'warn', brand.author ? `signing as "${brand.author}"` : 'no author name', brand.author ? undefined : 'set "author" in config/brand.json');
  return out;
};

const freeGb = async (dir: string): Promise<number | null> => {
  try {
    const { statfsSync } = await import('node:fs');
    const s = statfsSync(dir);
    return (s.bavail * s.bsize) / 1024 ** 3;
  } catch {
    return null;
  }
};

// ------------------------------------------------------------------ setup

/** curl understands every proxy this kind of machine may have; fetch is the reserve. */
const download = async (url: string, file: string): Promise<void> => {
  const tmp = `${file}.part`;
  try {
    await run('curl', ['-fSL', '--retry', '3', '--connect-timeout', '20', '-o', tmp, url], { maxBuffer: 1 << 24 });
  } catch (e) {
    if ((e as { code?: string }).code !== 'ENOENT') throw new Error((e as { stderr?: string }).stderr?.trim().split('\n').at(-1) ?? (e as Error).message);
    const r = await fetch(url, { redirect: 'follow' });
    if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
    await pipeline(Readable.fromWeb(r.body as import('node:stream/web').ReadableStream), createWriteStream(tmp));
  }
  renameSync(tmp, file);
};

/** Remembers what was found on this computer in .env, which is never committed. */
const saveEnv = (root: string, values: Record<string, string>): void => {
  const f = path.join(root, '.env');
  const old = existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter((l) => l && !Object.keys(values).some((k) => l.startsWith(`${k}=`))) : ['# written by `npm run setup` for this computer'];
  writeFileSync(f, `${[...old, ...Object.entries(values).map(([k, v]) => `${k}=${v}`)].join('\n')}\n`);
  Object.assign(process.env, values);
};

const npmInstall = async (root: string, packages: string[]): Promise<void> => {
  // kept apart from the project so that package-lock.json stays as it is
  const dir = path.join(root, '.cache/tools');
  mkdirSync(dir, { recursive: true });
  if (!existsSync(path.join(dir, 'package.json'))) writeFileSync(path.join(dir, 'package.json'), '{"name":"reels-tools","private":true}\n');
  const npm = process.env.npm_execpath;
  const args = ['install', '--no-audit', '--no-fund', '--loglevel=error', ...packages];
  if (npm && /\.c?js$/.test(npm)) await run(process.execPath, [npm, ...args], { cwd: dir, maxBuffer: 1 << 24 });
  else await run(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, { cwd: dir, maxBuffer: 1 << 24, shell: process.platform === 'win32' });
};

const setupFfmpeg = async (root: string, log: (m: string) => void): Promise<string> => {
  const now = await ffmpegReport(ffmpegPath(), ffprobePath());
  if (now.ok) return `ffmpeg: ${now.version}`;
  log(`FFmpeg is ${now.version ? `incomplete (${now.missing.join(', ')})` : 'not installed'}; bringing a complete build into the project`);
  const tools = path.join(root, '.cache/tools/node_modules');
  const exe = process.platform === 'win32' ? '.exe' : '';
  const key = `${process.platform}-${process.arch}`;
  for (const [pkg, bin] of [['ffmpeg-static@5.3.0', path.join(tools, 'ffmpeg-static', `ffmpeg${exe}`)], ['@ffmpeg-installer/ffmpeg@1.1.0', path.join(tools, '@ffmpeg-installer', key, `ffmpeg${exe}`)]] as const) {
    try {
      await npmInstall(root, [pkg, '@ffprobe-installer/ffprobe@2.1.2']);
      const probe = path.join(tools, '@ffprobe-installer', key, `ffprobe${exe}`);
      const got = await ffmpegReport(bin, probe);
      if (got.ok) {
        saveEnv(root, { FFMPEG_PATH: bin, FFPROBE_PATH: probe });
        return `ffmpeg: ${got.version} (inside the project)`;
      }
      log(`${pkg}: ${got.missing.join(', ')}`);
    } catch (e) {
      log(`${pkg}: ${(e as Error).message.split('\n')[0]}`);
    }
  }
  throw new Error('no complete FFmpeg could be installed. Install one by hand and set FFMPEG_PATH and FFPROBE_PATH in .env');
};

/** The browser Remotion would have downloaded, for networks that only open through a proxy. */
export const browserFromZip = async (root: string, url: string): Promise<string> => {
  const dir = path.join(root, '.cache/tools/chrome-headless-shell');
  mkdirSync(dir, { recursive: true });
  const zip = path.join(root, '.cache/tools/browser.zip');
  await download(url, zip);
  const inner = createRequire(require.resolve('@remotion/renderer'));
  await (inner('extract-zip') as (z: string, o: { dir: string }) => Promise<void>)(zip, { dir });
  rmSync(zip, { force: true });
  const exe = readdirSync(dir, { recursive: true }).map(String).find((f) => /^(chrome-headless-shell|headless_shell)(\.exe)?$/.test(path.basename(f)) && statSync(path.join(dir, f)).isFile());
  if (!exe) throw new Error('the archive has no browser inside');
  if (process.platform !== 'win32') chmodSync(path.join(dir, exe), 0o755);
  return path.join(dir, exe);
};

/**
 * Chromium packed for computers with almost nothing. It needs very little of the system, and even that comes with it:
 * the second answer runs it with its own libraries. The one for x64 travels in npm, for networks where only the
 * registry is reachable; the one for ARM, only in the releases of the same project.
 */
const CHROMIUM = '158.0.1';
export const spareBrowser = async (root: string): Promise<[string, string]> => {
  const dir = path.join(root, '.cache/tools/chromium');
  let bin = path.join(root, '.cache/tools/node_modules/@sparticuz/chromium/bin');
  if (process.arch === 'arm64') {
    bin = path.join(dir, 'pack');
    mkdirSync(bin, { recursive: true });
    await download(`https://github.com/Sparticuz/chromium/releases/download/v${CHROMIUM}/chromium-v${CHROMIUM}-pack.arm64.tar`, path.join(bin, 'pack.tar'));
    await run('tar', ['-xf', 'pack.tar'], { cwd: bin });
  } else await npmInstall(root, [`@sparticuz/chromium@${CHROMIUM}`]);
  mkdirSync(dir, { recursive: true });
  const exe = path.join(dir, 'chrome-headless-shell');
  for (const [from, to] of [['chromium.br', exe], ['swiftshader.tar.br', path.join(dir, 'swiftshader.tar')], ['al2023.tar.br', path.join(dir, 'libraries.tar')]] as const) {
    await pipeline(createReadStream(path.join(bin, from)), createBrotliDecompress(), createWriteStream(to));
    if (to.endsWith('.tar')) {
      await run('tar', ['-xf', path.basename(to)], { cwd: dir });
      rmSync(to);
    }
  }
  if (process.arch === 'arm64') rmSync(bin, { recursive: true, force: true });
  chmodSync(exe, 0o755);
  const wrapper = path.join(dir, 'with-libraries', 'chrome-headless-shell');
  mkdirSync(path.dirname(wrapper), { recursive: true });
  writeFileSync(wrapper, `#!/bin/sh\nLD_LIBRARY_PATH="${dir}/lib\${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" exec "${exe}" "$@"\n`);
  chmodSync(wrapper, 0o755);
  return [exe, wrapper];
};

const setupBrowser = async (root: string, log: (m: string) => void): Promise<string> => {
  const tried: string[] = [];
  const test = async (browser: string | null, name: string): Promise<string | null> => {
    const g = await probeGraphics(browser);
    if (!g.gl) {
      tried.push(`${name}: ${g.why}`);
      return null;
    }
    saveEnv(root, { ...(browser ? { REELS_BROWSER: browser } : {}), REELS_GL: g.gl });
    return `browser: ${name}, graphics "${g.gl}" (${g.renderer})`;
  };
  const fixed = process.env.REELS_BROWSER;
  if (fixed && existsSync(fixed)) {
    const ok = await test(fixed, fixed);
    if (ok) return ok;
  }
  // the shell that Remotion was tested with. In a process of its own: its downloader does not know about proxies and falls hard
  let url = '';
  try {
    if (!managedShell(root)) {
      log('downloading Chrome Headless Shell');
      await run(process.execPath, ['-e', "require('@remotion/renderer').ensureBrowser({ logLevel: 'error' }).then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1); })"], { cwd: root, maxBuffer: 1 << 24, timeout: 600000 });
    }
    const ok = await test(null, 'Chrome Headless Shell');
    if (ok) return ok;
  } catch (e) {
    const said = String((e as { stderr?: string }).stderr || (e as Error).message);
    url = /https:\/\/remotion\.media\/[^\s?]+\.zip/.exec(said)?.[0] ?? '';
    tried.push(`download: ${said.trim().split('\n')[0]!.slice(0, 160)}`);
  }
  if (url) {
    try {
      log('trying the same download with curl');
      const ok = await test(await browserFromZip(root, url), 'Chrome Headless Shell');
      if (ok) return ok;
    } catch (e) {
      tried.push(`curl: ${(e as Error).message.split('\n')[0]}`);
    }
  }
  for (const b of systemBrowsers()) {
    const ok = await test(b, b);
    if (ok) return ok;
  }
  if (process.platform === 'linux' && ['x64', 'arm64'].includes(process.arch)) {
    try {
      log('trying a Chromium that brings its own libraries');
      const [alone, withLibraries] = await spareBrowser(root);
      const ok = (await test(alone, 'packed Chromium')) ?? (await test(withLibraries, 'packed Chromium, with its own system libraries'));
      if (ok) return ok;
    } catch (e) {
      tried.push(`packed Chromium: ${(e as Error).message.split('\n')[0]}`);
    }
  }
  throw new Error(`no browser that can draw the films. ${tried.join(' | ')}`);
};

/** Voice models come from the Piper project; the sherpa-onnx releases on GitHub are the mirror. */
const setupVoice = async (root: string, v: string, log: (m: string) => void): Promise<string> => {
  const dir = path.join(root, 'voices');
  mkdirSync(dir, { recursive: true });
  const onnx = path.join(dir, `${v}.onnx`);
  if (existsSync(onnx) && statSync(onnx).size > 1e6 && existsSync(`${onnx}.json`)) return `voice ${v}: already installed`;
  const m = /^([a-z]{2})_([A-Z]{2})-([^-]+)-(\w+)$/.exec(v);
  if (!m) throw new Error(`"${v}" does not look like a Piper voice (expected something like es_ES-davefx-medium)`);
  log(`downloading voice ${v} (60-110 MB)`);
  const hub = `https://huggingface.co/rhasspy/piper-voices/resolve/main/${m[1]}/${m[1]}_${m[2]}/${m[3]}/${m[4]}/${v}.onnx`;
  try {
    await download(`${hub}.json`, `${onnx}.json`);
    await download(hub, onnx);
  } catch (e) {
    log(`Hugging Face is not reachable (${(e as Error).message}); using the GitHub mirror`);
    const tar = path.join(dir, `${v}.tar.bz2`);
    const inner = `vits-piper-${v}`;
    await download(`https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/${inner}.tar.bz2`, tar);
    await unpack(tar, dir, [`${inner}/${v}.onnx`, `${inner}/${v}.onnx.json`]);
    renameSync(path.join(dir, inner, `${v}.onnx`), onnx);
    renameSync(path.join(dir, inner, `${v}.onnx.json`), `${onnx}.json`);
    rmSync(path.join(dir, inner), { recursive: true, force: true });
    rmSync(tar, { force: true });
  }
  return `voice ${v}: installed`;
};

/** tar comes with every system, but bzip2 does not always; Python is the reserve. */
const unpack = async (tar: string, dir: string, members: string[]): Promise<void> => {
  try {
    await run('tar', ['-xjf', path.basename(tar), ...members], { cwd: dir });
  } catch (first) {
    try {
      await run('python3', ['-I', '-c', 'import sys,tarfile\nt=tarfile.open(sys.argv[1],"r:bz2")\nfor m in sys.argv[2:]: t.extract(m,".")', path.basename(tar), ...members], { cwd: dir });
    } catch {
      throw new Error(`cannot unpack ${path.basename(tar)}: ${(first as Error).message.split('\n')[0]}`);
    }
  }
};

export type SetupStep = { step: string; ok: boolean; message: string; optional: boolean };
/** Leaves the computer ready. A missing voice does not stop anything: silent films do not need it. */
export const setup = async (root: string, voices: string[], log: (m: string) => void): Promise<SetupStep[]> => {
  const steps: SetupStep[] = [];
  const step = async (name: string, optional: boolean, f: () => Promise<string>) => {
    try {
      steps.push({ step: name, ok: true, message: await f(), optional });
    } catch (e) {
      steps.push({ step: name, ok: false, message: (e as Error).message, optional });
    }
    log(`${steps.at(-1)!.ok ? 'ok  ' : optional ? 'warn' : 'FAIL'} ${steps.at(-1)!.message}`);
  };
  await step('ffmpeg', false, () => setupFfmpeg(root, log));
  await step('browser', false, () => setupBrowser(root, log));
  for (const v of voices) await step(`voice ${v}`, true, () => setupVoice(root, v, log));
  return steps;
};
