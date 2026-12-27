import { z } from 'zod';

/*
 * Two layers live here:
 *   StorySchema  the JSON an author or an agent writes. Documented, strict, forgiving with names.
 *   Reel         what the engine works with after `toReel` has filled in the shorthand (core/story.ts).
 */

export const THEMES = [
  'human-nature', 'psychology', 'philosophy', 'nostalgia', 'relationships', 'existentialism',
  'satire', 'dark-humor', 'absurdity', 'aging', 'childhood', 'mortality',
] as const;
export type ThemeId = (typeof THEMES)[number];

export const EMOTIONS = ['identification', 'nostalgia', 'surprise', 'laughter', 'curiosity', 'discomfort', 'reflection', 'empathy', 'realization'] as const;
export type EmotionId = (typeof EMOTIONS)[number];

export const STYLES = [
  'cinematic-photography', 'analog-photography', 'childhood-scene', 'dark-comedy', 'editorial-illustration', 'surreal',
  'cartoon', 'minimal-typography', 'handwritten', 'typewriter', 'psychological-symbolism', 'documentary', 'conversation', 'visual-metaphor', 'narrative-twist',
] as const;
export type StyleId = (typeof STYLES)[number];

export const TEMPLATES = [
  'sunlit-room', 'match', 'typewriter', 'fogged-window', 'lighthouse', 'rooftop-sign', 'corridor', 'inkblot', 'museum-label', 'intertitle', 'classifieds', 'night-train',
  'photograph', 'slides', 'chat', 'cartoon', 'head-house', 'receipt', 'letter', 'blank-page', 'engraving', 'table',
] as const;
export type TemplateId = (typeof TEMPLATES)[number];

export const MOODS = ['felt-piano', 'cold-strings', 'pulse', 'chamber', 'duet', 'crooked-waltz', 'limping-march'] as const;
export type MoodId = (typeof MOODS)[number];

export const AMBIENCES = ['room-tone', 'rain', 'sea', 'city', 'corridor', 'gallery', 'projector', 'train', 'clock', 'wind', 'night', 'party', 'supermarket', 'phone-line'] as const;
export type AmbienceId = (typeof AMBIENCES)[number];

export const TRANSITIONS = ['cut', 'dissolve', 'dip', 'light', 'focus'] as const;
export type TransitionId = (typeof TRANSITIONS)[number];

export const CAMERAS = ['still', 'push-in', 'pull-out', 'pan-left', 'pan-right', 'tilt-up', 'tilt-down', 'drift'] as const;
export type CameraId = (typeof CAMERAS)[number];

/** 12-25 seconds unless a story asks for more with "duration": { "max": n }. */
export const LIMITS = { minSeconds: 12, maxSeconds: 25, hardMaxSeconds: 90, fps: 30, width: 1080, height: 1920 } as const;

export const strip = (s: string): string =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[\s_]+/g, '-');

const alias = <T extends string>(ids: readonly T[], names: Record<string, T>) =>
  z.preprocess((v) => (typeof v === 'string' ? (names[strip(v)] ?? strip(v)) : v), z.enum(ids as unknown as [T, ...T[]]));

const Theme = alias(THEMES, {
  'naturaleza-humana': 'human-nature', psicologia: 'psychology', filosofia: 'philosophy', relaciones: 'relationships', amor: 'relationships',
  existencialismo: 'existentialism', satira: 'satire', 'satira-social': 'satire', 'social-satire': 'satire', 'humor-negro': 'dark-humor', 'dark-humour': 'dark-humor',
  absurdo: 'absurdity', vejez: 'aging', ageing: 'aging', infancia: 'childhood', mortalidad: 'mortality', muerte: 'mortality',
});
const Emotion = alias(EMOTIONS, {
  identificacion: 'identification', sorpresa: 'surprise', risa: 'laughter', curiosidad: 'curiosity', incomodidad: 'discomfort', 'emotional-discomfort': 'discomfort',
  reflexion: 'reflection', empatia: 'empathy', revelacion: 'realization', 'unexpected-realization': 'realization',
});
const Style = alias(STYLES, {
  'vintage-analog-photography': 'analog-photography', 'nostalgic-childhood-scenes': 'childhood-scene', 'surreal-conceptual-art': 'surreal', 'satirical-cartoon': 'cartoon', 'satirical-cartoons': 'cartoon',
  'black-and-white-editorial-illustration': 'editorial-illustration', 'minimalist-typography': 'minimal-typography', 'animated-handwritten-letters': 'handwritten', 'typewriter-storytelling': 'typewriter',
  'vintage-documentary': 'documentary', 'animated-conversation': 'conversation', 'animated-conversations': 'conversation', 'visual-metaphors': 'visual-metaphor',
});

export const SoundCue = z.preprocess(
  (v) => (typeof v === 'string' ? { sound: v } : v),
  z.object({
    sound: z.string().describe('An effect from `npm run assets -- --kind sound`, or "asset:<id>" / a file path'),
    at: z.number().min(-3).max(60).default(0).describe('Seconds after the scene starts (negative = just before)'),
    volume: z.number().min(-40).max(12).default(-14).describe('Decibels. -14 is clearly present, -26 is background'),
    pan: z.number().min(-1).max(1).default(0),
    seconds: z.number().min(0.1).max(60).optional().describe('Length, for sounds that can be held'),
  }).strict(),
);
export type SoundCue = z.infer<typeof SoundCue>;

const CameraMove = z.union([
  z.enum(CAMERAS),
  z.object({
    from: z.tuple([z.number(), z.number(), z.number()]).describe('[x, y, zoom]: the point of the picture (0-1) at the centre of the frame, and how much it is enlarged'),
    to: z.tuple([z.number(), z.number(), z.number()]).optional(),
  }).strict(),
]);
export type CameraMove = z.infer<typeof CameraMove>;

const SceneObject = z.object({
  text: z.string().max(180).default('').describe('Written on screen. *italic*, ~~struck out~~, | for a line break. Leave it out for a voice off screen or a wordless scene'),
  narration: z.union([z.string().max(240), z.literal(false)]).optional().describe('What is said, when it differs from the text. false = this scene is silent'),
  voice: z.string().optional().describe('Voice preset of config/brand.json for this line only'),
  from: z.string().max(40).optional().describe('Who speaks, in templates with characters: a name in "chat"; "a", "b" or "off" in "cartoon", where lines that start with a dash take turns if it is left out and the others are captions'),
  seconds: z.number().min(0.3).max(20).optional().describe('Minimum time this scene stays on screen'),
  pause: z.number().min(0).max(6).optional().describe('Extra silence after the scene'),
  image: z.string().optional().describe('"asset:<id>" from the library, or a path relative to the JSON file'),
  camera: CameraMove.optional(),
  focus: z.number().min(0).max(1).optional().describe('Which distance is sharp in a photograph: 0 = far, 1 = near'),
  transition: z.enum(TRANSITIONS).optional().describe('How this scene enters'),
  animation: z.string().max(24).optional().describe('How the words behave; the options depend on the template'),
  sound: z.union([SoundCue, z.array(SoundCue)]).optional(),
  note: z.string().max(400).optional().describe('For whoever reads the file. Ignored by the engine'),
}).strict();

const Scene = z.preprocess((v) => (typeof v === 'string' ? { text: v } : v), SceneObject);

const Signature = z.preprocess(
  (v) => (typeof v === 'string' ? { name: v } : v),
  z.object({
    name: z.string().max(60).optional(),
    work: z.string().max(90).optional().describe('Second line, such as a book title. Never use it under invented text: it would read as an excerpt'),
    image: z.string().optional().describe('Transparent PNG in assets/, replaces the written name'),
    hand: z.boolean().optional().describe('true = written by hand (default), false = typeset'),
  }).strict(),
);
export type Signature = z.infer<typeof Signature>;

const Music = z.preprocess(
  (v) => (typeof v === 'string' ? ((MOODS as readonly string[]).includes(v) ? { mood: v } : { file: v }) : v),
  z.object({
    mood: z.enum(MOODS).optional().describe('Composed for the story: harmony and silences follow the scenes'),
    file: z.string().optional().describe('Your own track: "asset:<id>" or a path. You must hold the rights'),
    from: z.number().min(0).optional().describe('Seconds to skip at the start of the file'),
    volume: z.number().min(-24).max(12).default(0),
  }).strict(),
);

const Audio = z.object({
  music: z.union([z.literal(false), Music]).optional(),
  ambience: z.union([z.literal(false), z.enum(AMBIENCES)]).optional().describe('Bed of the place. Left out = the template decides'),
  ambienceVolume: z.number().min(-24).max(12).default(0),
  effects: z.union([z.boolean(), z.number().min(0).max(2)]).default(true).describe('Sounds of the set: true, false or a level'),
}).strict();

const Subtitles = z.preprocess(
  (v) => (typeof v === 'string' ? { mode: v } : v),
  z.object({ mode: z.enum(['auto', 'always', 'off']).default('auto').describe('auto = only what is heard but not written'), size: z.enum(['normal', 'large']).default('normal') }).strict(),
);

const Duration = z.preprocess(
  (v) => (typeof v === 'number' ? { target: v } : v),
  z.object({ target: z.number().min(6).max(LIMITS.hardMaxSeconds).optional(), max: z.number().min(LIMITS.minSeconds).max(LIMITS.hardMaxSeconds).default(LIMITS.maxSeconds) }).strict(),
);

export const BLENDS = ['screen', 'multiply', 'soft', 'over'] as const;
export const MOTIONS = ['still', 'jitter', 'drift', 'rise', 'fall'] as const;
const Layer = z.preprocess(
  (v) => (typeof v === 'string' ? { asset: v } : v),
  z.object({
    asset: z.string().describe('"asset:<id>" of an overlay, a particle, a texture or an element, or a path relative to the JSON file'),
    blend: z.enum(BLENDS).optional().describe('screen = light, dust, snow; multiply = paper, stains; soft = the grain of a surface; over = an object with transparency. Left out = as the library says'),
    amount: z.number().min(0).max(1).optional(),
    motion: z.enum(MOTIONS).optional().describe('jitter = changes like damage on old film; drift = moves slowly; rise and fall = travels without end, in two depths'),
    place: z.tuple([z.number(), z.number(), z.number()]).optional().describe('[x, y, width] as fractions of the frame, for an object that stands somewhere'),
    turn: z.number().min(-180).max(180).default(0).describe('Degrees'),
  }).strict(),
);
export type Layer = z.infer<typeof Layer>;

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'use lowercase letters, digits and hyphens').max(80);

const Facebook = z.object({
  description: z.string().max(2200).default('').describe('Text of the post'),
  hashtags: z.array(z.string().max(60)).max(12).default([]),
}).strict();

export const StoryObject = z.object({
  id: slug.describe('Unique for ever: it links the film with its statistics'),
  title: z.string().max(90).optional(),
  theme: Theme,
  emotion: z.preprocess((v) => (typeof v === 'string' ? [v] : v), z.array(Emotion).min(1).max(3)).describe('What the viewer should feel. The first one is the priority'),
  style: Style.optional().describe('Visual style. Used to choose the template when none is given'),
  template: z.enum(TEMPLATES).optional().describe('See `npm run templates`. Left out = chosen for the theme and style, avoiding what was used recently'),
  hook: Scene.describe('First scene. It must be complete within two seconds'),
  scenes: z.array(Scene).min(1).max(12).describe('The story, in order'),
  close: Scene.optional().describe('Last line. Gets a silence before it and time after it. Left out = the last scene'),
  narration: z.union([z.boolean(), z.string()]).optional().describe('false, true (default voice) or a voice preset'),
  audio: Audio.optional(),
  subtitles: Subtitles.optional(),
  overlays: z.preprocess((v) => (Array.isArray(v) ? v : [v]), z.array(Layer).max(3)).optional().describe('Up to three pictures of the library laid over the finished frame of any template: dust, light leaks, snow, a stain, a stamp'),
  signature: z.union([z.literal(false), Signature]).optional(),
  duration: Duration.optional().describe('Target in seconds, or { target, max }. Only silences stretch'),
  loop: z.boolean().optional(),
  seed: z.number().int().nonnegative().optional().describe('Same seed = same film. Change it for another light, take or stain'),
  options: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.array(z.string()), z.array(z.number())])).default({}).describe('Options of the template'),
  facebook: Facebook.optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'write the date as 2027-01-31').optional().describe('Planned publication day'),
  output: z.string().regex(/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u, 'letters, digits, spaces, dots, hyphens').max(90).optional().describe('File name without extension. Defaults to the id'),
  note: z.string().max(1000).optional(),
}).strict();
export type Story = z.infer<typeof StoryObject>;
export type StoryInput = z.input<typeof StoryObject>;

// ------------------------------------------------------------------ what the engine works with

export type Beat = {
  text: string;
  say?: string;
  voice?: string;
  from?: string;
  pause: number;
  seconds?: number;
  image?: string;
  camera?: CameraMove;
  focus?: number;
  transition?: TransitionId;
  animation?: string;
  sounds: SoundCue[];
};

export type Reel = {
  id: string;
  title: string;
  theme: ThemeId;
  emotion: EmotionId[];
  style?: StyleId;
  template?: TemplateId;
  hook: Beat;
  body: Beat[];
  close: Beat;
  voice?: boolean | string;
  subtitles: 'auto' | 'always' | 'off';
  subtitleSize: 'normal' | 'large';
  music?: false | { mood?: MoodId; file?: string; from?: number; gainDb: number };
  ambience?: false | AmbienceId;
  ambienceDb: number;
  foley: boolean | number;
  loop?: boolean;
  seconds?: number;
  maxSeconds: number;
  signature?: false | Signature;
  seed?: number;
  props: Record<string, string | number | boolean | string[] | number[]>;
  layers: Layer[];
  post: { caption: string; hashtags: string[] };
  date?: string;
  output: string;
  /** Folder of the JSON file, for relative image and sound paths. */
  base?: string;
};

export const VoicePresetSchema = z.object({
  /** piper = offline synthetic voice. files = your own recordings, one per line. */
  engine: z.enum(['piper', 'files']).default('piper'),
  /** piper: model name in voices/. files: folder holding <story id>/1.wav, 2.wav... (wav, mp3, m4a, ogg). */
  model: z.string().default('es_ES-davefx-medium'),
  speaker: z.number().int().optional(),
  /** 1 = the model's natural pace; 0.9 = slower. */
  rate: z.number().min(0.6).max(1.4).default(0.9),
  /** Semitones. Negative = deeper. */
  pitch: z.number().min(-7).max(7).default(0),
  space: z.enum(['close', 'room', 'cathedral', 'telephone']).default('close'),
  /** 0-1: the unsteadiness of age. */
  tremor: z.number().min(0).max(1).default(0),
  gainDb: z.number().min(-18).max(12).default(0),
}).strict();
export type VoicePreset = z.infer<typeof VoicePresetSchema>;

export const BrandSchema = z.object({
  $comment: z.string().optional(),
  /** Public name. It signs every film. */
  author: z.string().default(''),
  signature: z.union([z.literal(false), Signature]).default({}),
  voices: z.record(z.string(), VoicePresetSchema),
  narrator: z.string().default('narrator'),
  /** 1 = the size each template was designed for. */
  textScale: z.number().min(0.85).max(1.25).default(1),
  audio: z.object({
    lufs: z.number().min(-24).max(-9).default(-14),
    truePeakDb: z.number().min(-6).max(-0.5).default(-1.5),
    /** How far the music drops while someone speaks. */
    duckDb: z.number().min(0).max(24).default(9),
    musicDb: z.number().min(-24).max(12).default(0),
    foleyDb: z.number().min(-24).max(12).default(0),
  }).strict().prefault({}),
  video: z.object({
    crf: z.number().min(12).max(30).default(18),
    maxMbps: z.number().min(4).max(25).default(14),
    preset: z.enum(['ultrafast', 'veryfast', 'fast', 'medium', 'slow']).default('medium'),
  }).strict().prefault({}),
}).strict();
export type Brand = z.infer<typeof BrandSchema>;
