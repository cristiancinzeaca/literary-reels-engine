import { z } from 'zod';
import { StoryObject, type Beat, type Reel, type SoundCue, type Story } from './schema.ts';

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);

/** One line per scene. ">" marks a line that is heard but not written; "..." alone is a wordless pause. */
const fromScript = (script: string): unknown[] =>
  script.split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => {
    if (/^(\.{3}|…)$/.test(l)) return { seconds: 1.8 };
    if (l.startsWith('>')) return { narration: l.slice(1).trim() };
    return l;
  });

const RENAMED: [string, string][] = [['body', 'scenes'], ['props', 'options'], ['voice', 'narration'], ['emotions', 'emotion'], ['emotionalObjective', 'emotion'], ['visualStyle', 'style'], ['filename', 'output'], ['overlay', 'overlays'], ['layers', 'overlays']];
const SCENE_RENAMED: [string, string][] = [['say', 'narration'], ['onScreenText', 'text'], ['duration', 'seconds'], ['sounds', 'sound'], ['background', 'image'], ['speaker', 'from']];

const rename = (o: Raw, pairs: [string, string][]): Raw => {
  const out = { ...o };
  for (const [a, b] of pairs) if (a in out && !(b in out)) {
    out[b] = out[a];
    delete out[a];
  }
  return out;
};
const scene = (v: unknown): unknown => (isObject(v) ? rename(v, SCENE_RENAMED) : v);

/** Accepts older field names and the one-string `script`, so a file never fails for a synonym. */
export const upgrade = (raw: unknown): unknown => {
  if (!isObject(raw)) return raw;
  let o = rename(raw, RENAMED);
  const script = o.script ?? o.story;
  if (typeof script === 'string') {
    const lines = fromScript(script);
    delete o.script;
    delete o.story;
    o = { ...o, hook: o.hook ?? lines.shift(), close: o.close ?? (lines.length > 1 ? lines.pop() : undefined), scenes: o.scenes ?? lines };
  }
  if ('hook' in o) o.hook = scene(o.hook);
  if (o.close !== undefined) o.close = scene(o.close);
  else delete o.close;
  if (Array.isArray(o.scenes)) o.scenes = o.scenes.map(scene);
  // flat audio fields and the first version's names
  const audio: Raw = isObject(o.audio) ? { ...o.audio } : {};
  if ('music' in o) {
    const m = o.music;
    audio.music ??= isObject(m) ? rename(m, [['gainDb', 'volume']]) : m;
    delete o.music;
  }
  if ('foley' in o) {
    audio.effects ??= o.foley;
    delete o.foley;
  }
  if (Object.keys(audio).length) o.audio = audio;
  if ('seconds' in o) {
    o.duration ??= o.seconds;
    delete o.seconds;
  }
  const post = o.post ?? o.publication;
  if (isObject(post)) {
    o.facebook ??= rename(post, [['caption', 'description'], ['text', 'description']]);
    delete o.post;
    delete o.publication;
  }
  return o;
};

export const StorySchema = z.preprocess(upgrade, StoryObject);

const Defaults = z.record(z.string(), z.unknown());
/** One story, a list, or { defaults, stories }. */
export const readStories = (raw: unknown): { ok: true; stories: Story[] } | { ok: false; issues: string[] } => {
  let list: unknown[];
  if (Array.isArray(raw)) list = raw;
  else if (isObject(raw) && (Array.isArray(raw.stories) || Array.isArray(raw.reels))) {
    const known = new Set(['stories', 'reels', 'defaults', 'title', 'note', '$schema', 'week', 'from', 'to']);
    const extra = Object.keys(raw).filter((k) => !known.has(k));
    if (extra.length) return { ok: false, issues: extra.map((k) => `${k}: unknown field next to "stories"`) };
    const d = Defaults.safeParse(raw.defaults ?? {});
    if (!d.success) return { ok: false, issues: ['defaults: must be an object'] };
    list = ((raw.stories ?? raw.reels) as unknown[]).map((s) => merge(upgrade(d.data) as Raw, upgrade(s)));
  } else list = [raw];
  if (!list.length) return { ok: false, issues: ['stories: the list is empty'] };
  const stories: Story[] = [];
  const issues: string[] = [];
  list.forEach((s, i) => {
    const at = isObject(s) && typeof s.id === 'string' ? s.id : list.length > 1 ? `story ${i + 1}` : '';
    const clean = isObject(s) ? Object.fromEntries(Object.entries(s).filter(([k]) => k !== '$schema')) : s;
    const r = StorySchema.safeParse(clean);
    if (r.success) stories.push(r.data);
    else issues.push(...explain(r.error).map((m) => (at ? `${at} › ${m}` : m)));
  });
  return issues.length ? { ok: false, issues } : { ok: true, stories };
};

/** Defaults never overwrite; objects such as audio and facebook are merged field by field. */
const merge = (d: Raw, s: unknown): unknown => {
  if (!isObject(s)) return s;
  const out: Raw = { ...d, ...s };
  for (const k of ['audio', 'facebook', 'options', 'duration', 'subtitles']) if (isObject(d[k]) && isObject(s[k])) out[k] = { ...(d[k] as Raw), ...(s[k] as Raw) };
  return out;
};

/** zod reports every branch of a union; keep the one that got furthest. */
export const explain = (e: z.ZodError): string[] => {
  const flat = (list: z.core.$ZodIssue[], base: PropertyKey[] = []): { path: PropertyKey[]; message: string }[] =>
    list.flatMap((i) => {
      const p = [...base, ...i.path];
      if (i.code === 'invalid_union' && i.errors.length) {
        const branches = i.errors.map((b) => flat(b, p));
        return branches.sort((a, b) => Math.max(...b.map((x) => x.path.length)) - Math.max(...a.map((x) => x.path.length)) || a.length - b.length)[0]!;
      }
      return [{ path: p, message: i.message }];
    });
  return [...new Set(flat(e.issues).map((i) => `${i.path.map(String).join('.') || '(file)'}: ${i.message}`))];
};

const beat = (s: NonNullable<Story['hook']>): Beat => {
  const sounds: SoundCue[] = s.sound ? (Array.isArray(s.sound) ? s.sound : [s.sound]) : [];
  // a wordless scene still needs a length
  const wordless = !s.text && !s.narration;
  return {
    text: s.text, say: s.narration === false ? '' : s.narration, voice: s.voice, from: s.from, pause: s.pause ?? 0,
    seconds: s.seconds ?? (wordless ? 1.8 : undefined), image: s.image, camera: s.camera, focus: s.focus, transition: s.transition, animation: s.animation, sounds,
  };
};

/** From the public format to the engine's own. */
export const toReel = (s: Story, base?: string): Reel => {
  const scenes = s.scenes.map(beat);
  const close = s.close ? beat(s.close) : scenes.pop()!;
  const music = s.audio?.music;
  return {
    id: s.id,
    title: s.title ?? (s.hook.text || (typeof s.hook.narration === 'string' ? s.hook.narration : s.id)).replace(/[*~|]/g, '').replace(/\s+/g, ' '),
    theme: s.theme, emotion: s.emotion, style: s.style, template: s.template,
    hook: beat(s.hook), body: scenes, close,
    voice: s.narration,
    layers: s.overlays ?? [],
    subtitles: s.subtitles?.mode ?? 'auto', subtitleSize: s.subtitles?.size ?? 'normal',
    music: music === undefined ? undefined : music === false ? false : { mood: music.mood, file: music.file, from: music.from, gainDb: music.volume },
    ambience: s.audio?.ambience, ambienceDb: s.audio?.ambienceVolume ?? 0, foley: s.audio?.effects ?? true,
    loop: s.loop, seconds: s.duration?.target, maxSeconds: s.duration?.max ?? 25,
    signature: s.signature, seed: s.seed, props: s.options,
    post: { caption: s.facebook?.description ?? '', hashtags: s.facebook?.hashtags ?? [] },
    date: s.date, output: s.output ?? s.id, base,
  };
};
