import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import type { BLENDS, MOTIONS } from '../core/schema.ts';
import { probe } from '../render/ffmpeg.ts';

/*
 * assets/ is the library. Every file may have an entry in assets/library.json that says where it comes
 * from and under which terms. Files are discovered by folder, so dropping one in is enough to use it;
 * without an entry it works, but the checks keep asking for its licence.
 */
export const KINDS = ['background', 'texture', 'illustration', 'font', 'music', 'sound', 'overlay', 'particle', 'element'] as const;
export type AssetKind = (typeof KINDS)[number];
export const FOLDERS: Record<AssetKind, string> = {
  background: 'backgrounds', texture: 'textures', illustration: 'illustrations', font: 'fonts', music: 'music', sound: 'sounds', overlay: 'overlays', particle: 'particles', element: 'elements',
};
const EXT: Record<AssetKind, RegExp> = {
  background: /\.(jpe?g|png|webp)$/i, texture: /\.(jpe?g|png|webp)$/i, illustration: /\.(jpe?g|png|webp)$/i, overlay: /\.(jpe?g|png|webp)$/i, particle: /\.(png|webp)$/i, element: /\.(png|webp|json)$/i,
  font: /\.(woff2|json)$/i, music: /\.(mp3|m4a|ogg|opus|flac|wav)$/i, sound: /\.(mp3|m4a|ogg|opus|flac|wav)$/i,
};

/** How an overlay is meant to be laid over a film. A story can say otherwise. */
export type LayerUse = { blend?: (typeof BLENDS)[number]; motion?: (typeof MOTIONS)[number]; amount?: number };
export type Provenance = { title?: string; source: string; author?: string; license: string; url?: string; tags?: string[]; use?: LayerUse; added?: string };
export type Asset = { id: string; kind: AssetKind; file: string; depth: string | null; bytes: number; info: Provenance | null };
type Manifest = { $comment?: string; assets: Record<string, Provenance> };

const manifestPath = (root: string) => path.join(root, 'assets/library.json');
export const readManifest = (root: string): Manifest => {
  const f = manifestPath(root);
  return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as Manifest) : { assets: {} };
};

const depthOf = (file: string): string | null => {
  const d = file.replace(/\.\w+$/, '.depth.png');
  return existsSync(d) ? d : null;
};

/** Everything in the library, found by looking. `file` is relative to assets/. */
export const listAssets = (root: string, kind?: AssetKind): Asset[] => {
  const base = path.join(root, 'assets');
  const { assets } = readManifest(root);
  return KINDS.filter((k) => !kind || k === kind).flatMap((k) => {
    const dir = path.join(base, FOLDERS[k]);
    if (!existsSync(dir)) return [];
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    return walk(dir).filter((f) => EXT[k].test(f) && !/\.depth\.png$/.test(f)).sort().map((f): Asset => {
      const id = path.basename(f).replace(/\.\w+$/, '');
      return { id, kind: k, file: path.relative(base, f).split(path.sep).join('/'), depth: /\.(jpe?g|png|webp)$/i.test(f) && depthOf(f) ? path.relative(base, depthOf(f)!).split(path.sep).join('/') : null, bytes: statSync(f).size, info: assets[id] ?? null };
    });
  });
};

export class AssetError extends Error {
  constructor(message: string, readonly hint: string) {
    super(message);
    this.name = 'AssetError';
  }
}

const near = (id: string, all: string[]): string[] => {
  const grams = (s: string) => new Set(Array.from({ length: Math.max(1, s.length - 1) }, (_, i) => s.slice(i, i + 2)));
  const g = grams(id);
  return all.map((a) => ({ a, n: [...grams(a)].filter((x) => g.has(x)).length })).filter((x) => x.n > 1).sort((x, y) => y.n - x.n).slice(0, 4).map((x) => x.a);
};

/** Turns "asset:phone-hall", "images/uno.jpg" or an absolute path into a file, or says clearly what is missing. */
export const locate = (ref: string, root: string, base: string | undefined, kinds: readonly AssetKind[]): { file: string; asset: Asset | null } => {
  const bare = ref.replace(/^asset:/, '');
  const all = listAssets(root).filter((a) => kinds.includes(a.kind));
  const hit = all.find((a) => a.id === bare || a.file === bare);
  if (hit) return { file: path.join(root, 'assets', hit.file), asset: hit };
  if (!ref.startsWith('asset:')) {
    for (const dir of [base, root, path.join(root, 'assets')]) {
      if (!dir) continue;
      const f = path.resolve(dir, ref);
      if (existsSync(f) && statSync(f).isFile()) return { file: f, asset: null };
    }
  }
  const like = near(bare, all.map((a) => a.id));
  throw new AssetError(`"${ref}" was not found`, `${like.length ? `did you mean ${like.join(', ')}? ` : ''}List the library with \`npm run assets\`, or give a path relative to the JSON file`);
};

export type Picture = { src: string; depth: string | null; w: number; h: number; use?: LayerUse };
const PICTURES: readonly AssetKind[] = ['background', 'illustration', 'texture', 'element'];
export const LAYERS: readonly AssetKind[] = ['overlay', 'particle', 'texture', 'element'];
const USE: Partial<Record<AssetKind, Required<LayerUse>>> = {
  overlay: { blend: 'screen', motion: 'still', amount: 0.6 }, particle: { blend: 'screen', motion: 'fall', amount: 0.7 },
  texture: { blend: 'soft', motion: 'still', amount: 0.5 }, element: { blend: 'over', motion: 'still', amount: 1 },
};

/** Copies pictures from outside the library to where the browser can read them. */
const publish = (file: string, root: string): string => {
  const h = createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 16);
  const rel = `_story/${h}${path.extname(file).toLowerCase()}`;
  const to = path.join(root, 'assets', rel);
  if (!existsSync(to)) {
    mkdirSync(path.dirname(to), { recursive: true });
    copyFileSync(file, to);
  }
  return rel;
};

/** Finds a picture and its distance map, and makes sure it can be decoded. */
export const findPicture = async (ref: string, root: string, base: string | undefined, kinds: readonly AssetKind[] = PICTURES): Promise<Picture> => {
  const { file, asset } = locate(ref, root, base, kinds);
  let size: { width?: number; height?: number } | undefined;
  try {
    size = (await probe(file)).streams.find((s) => s.codec_type === 'video');
  } catch {
    size = undefined;
  }
  if (!size?.width || !size.height) throw new AssetError(`"${ref}" is not a picture that can be read`, 'use JPEG, PNG or WebP');
  if (asset) return { src: asset.file, depth: asset.depth, w: size.width, h: size.height, ...(kinds === LAYERS ? { use: { ...USE[asset.kind], ...asset.info?.use } } : {}) };
  const d = depthOf(file);
  return { src: publish(file, root), depth: d ? publish(d, root) : null, w: size.width, h: size.height };
};

export type AssetIssue = { level: 'fail' | 'warn'; file: string; message: string; hint?: string };

/** Unreadable files, missing licences, entries without a file, names used twice. */
export const validateAssets = async (root: string): Promise<{ assets: Asset[]; issues: AssetIssue[] }> => {
  const assets = listAssets(root);
  const issues: AssetIssue[] = [];
  const seen = new Map<string, Asset>();
  for (const a of assets) {
    const twin = seen.get(a.id);
    if (twin) issues.push({ level: 'fail', file: a.file, message: `the id "${a.id}" is also used by ${twin.file}`, hint: 'rename one of them' });
    seen.set(a.id, a);
    const f = path.join(root, 'assets', a.file);
    if (!a.info && a.kind !== 'font') issues.push({ level: 'warn', file: a.file, message: 'no source or licence on record', hint: `npm run assets:add -- --file assets/${a.file} --source "..." --license "..."` });
    if (a.info && /unknown|desconocid|\?/i.test(a.info.license)) issues.push({ level: 'fail', file: a.file, message: `licence "${a.info.license}" does not allow publishing`, hint: 'replace the file or find out its terms' });
    if (a.bytes < 40) issues.push({ level: 'fail', file: a.file, message: 'the file is empty' });
    else if (a.kind !== 'font' && !f.endsWith('.json')) {
      try {
        const p = await probe(f);
        const v = p.streams.find((s) => s.codec_type === 'video');
        if (['background', 'illustration'].includes(a.kind) && v && (v.width! < 900 || v.height! < 1400)) issues.push({ level: 'warn', file: a.file, message: `${v.width}x${v.height} is small for a 1080x1920 film`, hint: 'use at least 1080x1920; 1296x2304 leaves room for the camera' });
        if (['music', 'sound'].includes(a.kind) && !p.streams.some((s) => s.codec_type === 'audio')) issues.push({ level: 'fail', file: a.file, message: 'there is no sound in this file' });
      } catch {
        issues.push({ level: 'fail', file: a.file, message: 'the file cannot be decoded', hint: 'export it again as JPEG, PNG, MP3 or WAV' });
      }
    }
  }
  const files = new Set(assets.map((a) => a.id));
  for (const id of Object.keys(readManifest(root).assets)) if (!files.has(id)) issues.push({ level: 'warn', file: `library.json › ${id}`, message: 'listed, but there is no such file' });
  return { assets, issues };
};

/** Registers a file, copying it into the right folder when it is outside the library. */
export const addAsset = (root: string, o: { file: string; kind: AssetKind; id?: string; depth?: string; info: Provenance }): Asset => {
  if (!existsSync(o.file)) throw new AssetError(`${o.file} does not exist`, 'check the path');
  if (!EXT[o.kind].test(o.file)) throw new AssetError(`${path.basename(o.file)} is not a ${o.kind}`, `accepted: ${EXT[o.kind].source.replace(/[\\$()?]/g, '')}`);
  const base = path.join(root, 'assets');
  const id = (o.id ?? path.basename(o.file).replace(/\.\w+$/, '')).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const clash = listAssets(root).find((a) => a.id === id);
  const inside = path.resolve(o.file).startsWith(base + path.sep);
  if (clash && path.join(base, clash.file) !== path.resolve(o.file)) throw new AssetError(`the id "${id}" is taken by ${clash.file}`, 'choose another with --id');
  if (!inside) {
    const to = path.join(base, FOLDERS[o.kind], `${id}${path.extname(o.file).toLowerCase()}`);
    mkdirSync(path.dirname(to), { recursive: true });
    copyFileSync(o.file, to);
    if (o.depth) copyFileSync(o.depth, to.replace(/\.\w+$/, '.depth.png'));
  }
  const m = readManifest(root);
  m.assets[id] = { ...o.info, added: new Date().toISOString().slice(0, 10) };
  m.assets = Object.fromEntries(Object.entries(m.assets).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(manifestPath(root), `${JSON.stringify(m, null, 2)}\n`);
  return listAssets(root).find((a) => a.id === id)!;
};
