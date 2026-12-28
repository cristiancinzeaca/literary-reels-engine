import { ffmpeg } from '../render/ffmpeg.ts';
import type { ResolvedReel } from '../core/resolve.ts';
import type { TemplateId } from '../core/schema.ts';
import type { Timeline } from '../core/timeline.ts';
import type { Stage } from '../render/video.ts';
import type { Check } from './types.ts';

/** Meta's margins for reels: 14 % top, 35 % bottom, 6 % on each side. */
export const SAFE = { left: 0.06, right: 0.94, top: 0.14, bottom: 0.65 } as const;

type Image = { w: number; h: number; d: Buffer };
export const decodePng = async (png: Buffer): Promise<Image> => {
  const w = png.readUInt32BE(16);
  const h = png.readUInt32BE(20);
  const { stdout } = await ffmpeg(['-v', 'error', '-f', 'png_pipe', '-i', 'pipe:0', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], png);
  return { w, h, d: stdout };
};

const LIN = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

export type Legibility = { coverage: number; box: [number, number, number, number]; outside: number; contrast: number; weakest: number; /** Height of the smallest line, as a share of the frame. */ line: number };

/** Compares the pixels of the words with the pixels just around them, in the finished picture. */
export const measure = (picture: Image, mask: Image, channel: 0 | 1): Legibility | null => {
  const { w, h } = picture;
  const m = new Uint8Array(w * h);
  const rows_ = new Uint16Array(h);
  let n = 0;
  let x0 = w, x1 = 0, y0 = h, y1 = 0;
  let out = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = mask.d[(y * w + x) * 3 + channel]!;
    m[y * w + x] = v;
    if (v > 140) {
      n++;
      rows_[y]!++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      // an opening ¿ or « hangs a little outside the margin on purpose: nothing covers that side
      if (x < w * (SAFE.left - 0.018) || x > w * SAFE.right + 3 || y < h * SAFE.top - 3 || y > h * SAFE.bottom + 3) out++;
    }
  }
  if (n < 40) return null;
  const lum = (i: number) => 0.2126 * LIN[picture.d[i * 3]!]! + 0.7152 * LIN[picture.d[i * 3 + 1]!]! + 0.0722 * LIN[picture.d[i * 3 + 2]!]!;
  // the ring: close to a letter, but not on it
  const R = 7;
  const near = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let since = 99;
    for (let x = 0; x < w; x++) {
      since = m[y * w + x]! > 90 ? 0 : since + 1;
      if (since <= R) near[y * w + x] = 1;
    }
    since = 99;
    for (let x = w - 1; x >= 0; x--) {
      since = m[y * w + x]! > 90 ? 0 : since + 1;
      if (since <= R) near[y * w + x] = 1;
    }
  }
  const cols = 8;
  const rows = Math.max(1, Math.round((y1 - y0) / (h * 0.045)));
  const cell = Array.from({ length: cols * rows }, () => ({ t: 0, tn: 0, b: 0, bn: 0 }));
  let T = 0, TN = 0, B = 0, BN = 0;
  for (let y = y0; y <= y1; y++) for (let x = Math.max(0, x0 - R); x <= Math.min(w - 1, x1 + R); x++) {
    const i = y * w + x;
    const c = cell[Math.min(rows - 1, Math.floor(((y - y0) / Math.max(1, y1 - y0 + 1)) * rows)) * cols + Math.min(cols - 1, Math.max(0, Math.floor(((x - x0) / Math.max(1, x1 - x0 + 1)) * cols)))]!;
    if (m[i]! > 170) {
      const l = lum(i);
      T += l;
      TN++;
      c.t += l;
      c.tn++;
    } else if (near[i] && m[i]! < 25) {
      const l = lum(i);
      B += l;
      BN++;
      c.b += l;
      c.bn++;
    }
  }
  const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const good = cell.filter((c) => c.tn > 25 && c.bn > 25).map((c) => ratio(c.t / c.tn, c.b / c.bn)).sort((a, b) => a - b);
  // lines of text are bands of rows separated by white
  const bands: number[] = [];
  for (let y = 0, run = 0; y <= h; y++) {
    if (y < h && rows_[y]! > 1) run++;
    else if (run) {
      bands.push(run);
      run = 0;
    }
  }
  const tall = Math.max(...bands);
  const line = Math.min(...bands.filter((b) => b > tall * 0.4)) / h;
  return { line, coverage: n / (w * h), box: [x0 / w, y0 / h, x1 / w, y1 / h], outside: out / n, contrast: TN && BN ? ratio(T / TN, B / BN) : 1, weakest: good.length ? good[Math.floor(good.length * 0.15)]! : 1 };
};

/** Some sets start to leave a line well before the next one: a card has to fold first. */
const LEAVES: Partial<Record<TemplateId, number>> = { inkblot: 0.72 };

/** When each scene should be legible. null = a scene without words. */
export const momentsOf = (tl: Timeline, template: TemplateId): (number | null)[] => {
  const typed = (i: number) => tl.strokes.filter((s) => s.beat === i && s.kind !== 'return').at(-1)?.t;
  return tl.beats.map((b, i) => {
    if (!b.text && !b.say) return null;
    const done = typed(i) ?? (b.write ? b.start + b.write : b.text ? (b.reveal.at(-1) ?? b.start) + 0.35 : (b.spoken.at(-1)?.t0 ?? b.start) + 0.15);
    const latest = b.role === 'close' ? tl.duration - 0.9 : b.until - (LEAVES[template] ?? 0.5);
    // the hook is judged at two seconds sharp, unless somebody is still writing it
    return b.role === 'hook' && !b.write && typed(i) === undefined ? Math.min(2, latest) : Math.min(latest, Math.max(done + 0.25, b.start + 0.4));
  });
};

/** Looks at the moment each line should be readable, before rendering the whole film. */
export const checkFrames = async (stage: Stage, reel: ResolvedReel, tl: Timeline): Promise<Check[]> => {
  const out: Check[] = [];
  const moments = momentsOf(tl, reel.template);
  const beats = tl.beats.filter((_, i) => moments[i] !== null);
  const times = beats.map((b) => moments[b.index]!);
  const sign = tl.signature ? Math.min(tl.duration - (tl.loop ? 0.8 : 0.3), tl.signature.in + 1.3) : null;
  const all = [...times, ...(sign !== null ? [sign] : [])];
  const pictures = await Promise.all((await stage.stills(reel, tl, all, { scale: 0.5 })).map(decodePng));
  const masks = await Promise.all((await stage.stills(reel, tl, all, { scale: 0.5, mask: [...beats.map((b) => b.index), -1] })).map(decodePng));

  let worst = { contrast: 99, weakest: 99, who: '', scene: -1 };
  let outside = { v: 0, who: '', scene: -1 };
  let cut = { v: 1, who: '', scene: -1 };
  let small = { v: 1, who: '', scene: -1 };
  beats.forEach((b, i) => {
    const label = b.role === 'body' ? `scenes[${b.index - 1}]` : b.role;
    const m = measure(pictures[i]!, masks[i]!, b.text ? 0 : 1);
    if (!m) {
      const hidden = !b.text && reel.subtitles === 'off';
      out.push({ id: 'text-visible', level: hidden ? 'warn' : 'fail', value: label, scene: b.index, message: `${label} is not visible at ${times[i]!.toFixed(1)} s`, hint: hidden ? 'a line that is only heard is lost for viewers without sound' : 'look at it with `npm run preview`; another seed or template usually solves it' });
      return;
    }
    if (m.weakest < worst.weakest) worst = { contrast: m.contrast, weakest: m.weakest, who: label, scene: b.index };
    if (m.outside > outside.v) outside = { v: m.outside, who: label, scene: b.index };
    if (m.line < small.v) small = { v: m.line, who: label, scene: b.index };
    const margin = Math.min(m.box[0], 1 - m.box[2], m.box[1], 1 - m.box[3]);
    if (margin < cut.v) cut = { v: margin, who: label, scene: b.index };
  });
  if (!out.length) out.push({ id: 'text-visible', level: 'pass', message: 'every line is on screen when it should be' });
  if (worst.who) out.push({ id: 'contrast', level: worst.contrast < 2.2 || worst.weakest < 1.4 ? 'fail' : worst.contrast < 3 || worst.weakest < 1.8 ? 'warn' : 'pass', value: `${worst.contrast.toFixed(1)}:1 (weakest part ${worst.weakest.toFixed(1)}:1)`, limit: '3:1', scene: worst.scene, message: `lowest text contrast is in ${worst.who}`, hint: reel.layers.length ? 'lighten the overlays ("amount") or take them out' : reel.hook.image ? 'use a picture that is calmer where the words stand, or move them with "place"' : 'try another seed or template' });
  out.push({ id: 'safe-area', level: outside.v > 0.06 ? 'fail' : outside.v > 0.004 ? 'warn' : 'pass', value: `${(outside.v * 100).toFixed(1)} %`, limit: '0 %', scene: outside.scene, message: outside.v > 0.004 ? `${outside.who} is partly outside the area that Facebook and Instagram leave free` : 'all text is inside the area Facebook and Instagram leave free', hint: outside.v > 0.004 ? 'shorten the line' : undefined });
  if (cut.who) out.push({ id: 'text-overflow', level: cut.v < 0.012 ? 'fail' : 'pass', value: `${(cut.v * 100).toFixed(1)} %`, limit: '1.2 %', scene: cut.scene, message: cut.v < 0.012 ? `${cut.who} touches the edge of the frame` : 'no line is cut by the frame', hint: cut.v < 0.012 ? 'shorten the line' : undefined });
  if (small.who) out.push({ id: 'text-size', level: small.v < 0.0155 ? 'fail' : small.v < 0.02 ? 'warn' : 'pass', value: `${Math.round(small.v * 1920)} px`, limit: '38 px', scene: small.scene, message: `the smallest line is in ${small.who}`, hint: small.v < 0.02 ? 'shorten the line so that it can be set larger' : undefined });
  if (sign !== null) {
    const p = pictures.at(-1)!;
    const s = measure(p, masks.at(-1)!, 1) ?? measure(p, masks.at(-1)!, 0);
    out.push(s ? { id: 'signature', level: s.contrast < 1.8 ? 'warn' : 'pass', value: `${s.contrast.toFixed(1)}:1`, message: `signed "${reel.signature && reel.signature.name ? reel.signature.name : 'with an image'}"` } : { id: 'signature', level: 'fail', message: 'the signature is not visible', hint: 'check "author" in config/brand.json' });
  } else if (reel.signature === false) out.push({ id: 'signature', level: 'warn', message: 'this film is not signed', hint: 'remove "signature": false unless it is on purpose' });
  return out;
};
