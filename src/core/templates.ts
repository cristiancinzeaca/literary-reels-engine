import type { AmbienceId, EmotionId, MoodId, Reel, StyleId, TemplateId, ThemeId } from './schema.ts';
import type { Timeline } from './timeline.ts';
import { rng } from './math.ts';
import { STORY_SETS } from './templates-stories.ts';

/** min / natural / max seconds. The timeline only ever stretches silences, never words. */
export type Span = readonly [number, number, number];
export type Pace = { lead: number; gap: Span; turn: Span; tail: Span; cps: number };

/** Beds go under the whole film and can be replaced with "audio": { "ambience": ... }. */
export const FOLEY_IDS = [
  'room-tone', 'village-bell', 'wood-knock', 'match-strike', 'flame', 'puff', 'type-key', 'type-space', 'type-x', 'type-return', 'type-bell',
  'rain', 'glass-squeak', 'car-pass', 'sea', 'beam', 'neon-buzz', 'neon-strike', 'switch-off', 'city', 'corridor', 'footstep', 'paper-fold', 'gallery', 'heel',
  'projector', 'splice', 'pencil', 'paper-slide', 'train', 'clock',
  'wind', 'night', 'party', 'supermarket', 'phone-line',
  'phone-ring', 'phone-pickup', 'slide-change', 'shutter', 'pen', 'message-in', 'message-out', 'tap', 'vibrate', 'scanner-beep', 'receipt-print', 'paper-tear',
  'doorbell', 'door-open', 'door-close', 'knock', 'plate', 'cutlery', 'glass-clink', 'chair-scrape', 'service-bell', 'washing-machine', 'drawer', 'stairs', 'low-hit', 'breath-in',
] as const;
export type FoleyId = (typeof FOLEY_IDS)[number];
/** One sound event, placed on the same clock as the picture. */
/** `sound` is one of ours or, for the author's own effects, a file path resolved beforehand. */
export type Cue = { sound: FoleyId | (string & {}); at: number; dur?: number; db?: number; pan?: number; seed?: number; bed?: boolean };

export type PropDoc = { key: string; type: string; default: string; help: string };

export type TemplateMeta = {
  id: TemplateId;
  title: string;
  /** What physically reveals the words. This is the idea of the set. */
  device: string;
  bestFor: readonly ThemeId[];
  styles: readonly StyleId[];
  emotions: readonly EmotionId[];
  /** Pictures: 'required' = every film needs at least one. */
  images: 'required' | 'optional' | false;
  /** Scene fields this template reacts to, besides text, narration, seconds, pause and sound. */
  uses: readonly ('camera' | 'focus' | 'transition' | 'animation' | 'from' | 'image')[];
  /** Values that "animation" accepts here. */
  animations?: readonly string[];
  /** Characters that still read comfortably on a phone. */
  limits: { hook: number; body: number; close: number; beats: number };
  pace: Pace;
  loop: boolean;
  /** Default for `voice` when the reel does not say. */
  narrated: boolean;
  props: readonly PropDoc[];
  cues: (tl: Timeline, reel: Reel, seed: number) => Cue[];
};

const whole = (tl: Timeline) => ({ at: 0, dur: tl.duration, bed: true });
const beatsOf = (tl: Timeline) => tl.beats;

export const TEMPLATE_META: Record<TemplateId, TemplateMeta> = {
  'sunlit-room': {
    id: 'sunlit-room',
    title: 'La habitación',
    device: 'A day passes in seconds: sunlight from a high window crosses the wall and reads the lines one by one until it reaches an empty chair.',
    bestFor: ['nostalgia', 'relationships', 'philosophy'],
    styles: ['visual-metaphor', 'cinematic-photography'],
    emotions: ['nostalgia', 'empathy', 'reflection'],
    images: false,
    uses: [],
    limits: { hook: 52, body: 46, close: 40, beats: 6 },
    pace: { lead: 0.3, gap: [0.35, 0.75, 1.5], turn: [0.7, 1.35, 2.2], tail: [2.6, 3.4, 5], cps: 14 },
    loop: false,
    narrated: true,
    props: [
      { key: 'chair', type: '"empty" | "wobble" | "none"', default: 'empty', help: 'wobble = the chair rocks by itself when the close arrives' },
      { key: 'dado', type: 'hex colour', default: '#5d7a72', help: 'painted lower band of the wall' },
    ],
    cues: (tl, reel) => {
      const cues: Cue[] = [
        { sound: 'room-tone', ...whole(tl), db: -34 },
        { sound: 'village-bell', at: 0.15, dur: 5, db: -25, pan: -0.5 },
      ];
      if (reel.props.chair === 'wobble') {
        // one knock each time the short leg meets the tiles
        [-8, -13, -20].forEach((level, i) => cues.push({ sound: 'wood-knock', at: wobbleAt(tl) + ((i + 1) * Math.PI) / WOBBLE.rate, db: level, pan: 0.12, seed: i + 1 }));
      }
      return cues;
    },
  },

  match: {
    id: 'match',
    title: 'La cerilla',
    device: 'A match is struck in the dark. The wall is legible only while the flame lasts. A line that is heard and not written becomes a voice in the dark, with film subtitles.',
    bestFor: ['existentialism', 'dark-humor', 'philosophy'],
    styles: ['visual-metaphor', 'narrative-twist', 'conversation'],
    emotions: ['surprise', 'curiosity', 'laughter'],
    images: false,
    uses: [],
    limits: { hook: 44, body: 48, close: 40, beats: 6 },
    pace: { lead: 0.62, gap: [0.45, 0.85, 1.6], turn: [0.8, 1.5, 2.4], tail: [2.6, 3.3, 5], cps: 14 },
    loop: true,
    narrated: true,
    props: [{ key: 'wall', type: '"plaster" | "brick"', default: 'plaster', help: 'surface the words are painted on' }],
    cues: (tl) => {
      const out = matchOutAt(tl);
      return [
        { sound: 'match-strike', at: 0.02, db: -5, pan: 0.05 },
        { sound: 'flame', at: 0.3, dur: out - 0.25, db: -25, pan: 0.05 },
        { sound: 'puff', at: out - 0.06, db: -13, pan: 0.05 },
        { sound: 'room-tone', ...whole(tl), db: -40 },
      ];
    },
  },

  typewriter: {
    id: 'typewriter',
    title: 'La máquina de escribir',
    device: 'A letter is typed live. ~~struck words~~ are really typed, regretted and crossed out with x’s: the correction tells the truth.',
    bestFor: ['dark-humor', 'psychology', 'relationships', 'satire'],
    styles: ['typewriter', 'dark-comedy'],
    emotions: ['empathy', 'laughter', 'discomfort'],
    images: false,
    uses: [],
    limits: { hook: 44, body: 66, close: 44, beats: 6 },
    pace: { lead: 0.12, gap: [0.45, 0.75, 1.3], turn: [0.8, 1.3, 2.2], tail: [2.6, 3.2, 5], cps: 14 },
    loop: false,
    narrated: false,
    props: [{ key: 'heading', type: 'string', default: '', help: 'line already on the page when the film starts, e.g. "Querida hija:"' }],
    cues: (tl, _reel, seed) => {
      const r = rng(seed + 5);
      const cues: Cue[] = [{ sound: 'room-tone', ...whole(tl), db: -40 }];
      for (const s of tl.strokes) {
        const pan = -0.35 + (s.col / 21) * 0.7;
        const at = s.t;
        const sd = r.int(0, 11);
        if (s.kind === 'key') cues.push({ sound: 'type-key', at, db: -11 + r.range(-2, 1.5), pan, seed: sd });
        if (s.kind === 'x') cues.push({ sound: 'type-x', at, db: -9 + r.range(-1.5, 1.5), pan, seed: sd });
        if (s.kind === 'space') cues.push({ sound: 'type-space', at, db: -15 + r.range(-1.5, 1.5), pan, seed: sd });
        if (s.kind === 'return') cues.push({ sound: 'type-return', at, db: -12, pan: 0 });
      }
      return cues;
    },
  },

  'fogged-window': {
    id: 'fogged-window',
    title: 'El vaho',
    device: 'Someone writes with a finger on a fogged window. Rain and city lights behind; the letters start to run.',
    bestFor: ['relationships', 'nostalgia', 'psychology'],
    styles: ['handwritten', 'visual-metaphor'],
    emotions: ['nostalgia', 'empathy'],
    images: false,
    uses: [],
    limits: { hook: 40, body: 40, close: 34, beats: 5 },
    pace: { lead: 0.1, gap: [0.4, 0.8, 1.5], turn: [0.7, 1.3, 2.2], tail: [2.6, 3.2, 5], cps: 14 },
    loop: true,
    narrated: true,
    props: [{ key: 'city', type: '"amber" | "blue" | "green"', default: 'amber', help: 'colour of the night outside' }],
    cues: (tl) => [
      { sound: 'rain', ...whole(tl), db: -23 },
      ...beatsOf(tl).filter((b) => b.text).map((b, i): Cue => ({ sound: 'glass-squeak', at: b.start, dur: Math.max(0.5, (b.reveal.at(-1) ?? b.start) - b.start + 0.3), db: -27, seed: i, pan: -0.1 })),
      { sound: 'car-pass', at: tl.duration * 0.44, dur: 4.5, db: -26 },
    ],
  },

  lighthouse: {
    id: 'lighthouse',
    title: 'El faro',
    device: 'Words hang in the sea fog, invisible until the lighthouse beam sweeps across them.',
    bestFor: ['existentialism', 'philosophy', 'nostalgia'],
    styles: ['visual-metaphor', 'cinematic-photography'],
    emotions: ['reflection', 'realization'],
    images: false,
    uses: [],
    limits: { hook: 46, body: 50, close: 40, beats: 5 },
    pace: { lead: 0.2, gap: [0.6, 1.0, 1.7], turn: [0.8, 1.4, 2.3], tail: [2.6, 3.2, 5], cps: 13 },
    loop: true,
    narrated: true,
    props: [],
    cues: (tl) => [
      { sound: 'sea', ...whole(tl), db: -21 },
      ...beatsOf(tl).filter((b) => b.text).map((b, i): Cue => ({ sound: 'beam', at: b.start - 0.35, dur: 1.6, db: -22, seed: i })),
    ],
  },

  'rooftop-sign': {
    id: 'rooftop-sign',
    title: 'El letrero de la azotea',
    device: 'A luminous sign on a city rooftop, meant for advertising, confesses instead. Each line of letters flickers on while the windows below go dark.',
    bestFor: ['satire', 'relationships', 'dark-humor'],
    styles: ['visual-metaphor', 'dark-comedy'],
    emotions: ['laughter', 'identification'],
    images: false,
    uses: [],
    limits: { hook: 34, body: 32, close: 30, beats: 5 },
    pace: { lead: 0.12, gap: [0.45, 0.8, 1.5], turn: [0.8, 1.3, 2.2], tail: [2.6, 3.2, 5], cps: 13 },
    loop: true,
    narrated: false,
    props: [{ key: 'neon', type: '"red" | "green" | "white" | "amber"', default: 'red', help: 'colour of the tubes' }],
    cues: (tl, _r, seed) => {
      const r = rng(seed + 9);
      return [
        { sound: 'city', ...whole(tl), db: -27 },
        { sound: 'neon-buzz', ...whole(tl), db: -36 },
        ...beatsOf(tl).filter((b) => b.text).map((b, i): Cue => ({ sound: 'neon-strike', at: b.start - 0.05, db: -15, seed: i, pan: r.range(-0.3, 0.3) })),
        { sound: 'switch-off', at: tl.duration - 0.6, db: -18 },
      ];
    },
  },

  corridor: {
    id: 'corridor',
    title: 'El pasillo',
    device: 'An endless hallway. The lines retreat as you walk towards them, then pass straight through you.',
    bestFor: ['psychology', 'existentialism', 'dark-humor'],
    styles: ['psychological-symbolism', 'surreal'],
    emotions: ['discomfort', 'curiosity', 'realization'],
    images: false,
    uses: [],
    limits: { hook: 40, body: 44, close: 36, beats: 6 },
    pace: { lead: 0.1, gap: [0.4, 0.7, 1.3], turn: [0.8, 1.3, 2.2], tail: [2.6, 3.2, 5], cps: 14 },
    loop: true,
    narrated: true,
    props: [{ key: 'doors', type: '"closed" | "ajar"', default: 'closed', help: 'ajar = one door in the hallway leaks light' }],
    cues: (tl) => {
      const cues: Cue[] = [{ sound: 'corridor', ...whole(tl), db: -28 }];
      const step = 0.74;
      const n = Math.max(1, Math.round(tl.duration / step));
      for (let i = 0; i < n; i++) cues.push({ sound: 'footstep', at: (i + 0.35) * (tl.duration / n), db: -21, pan: i % 2 ? 0.12 : -0.12, seed: i });
      return cues;
    },
  },

  inkblot: {
    id: 'inkblot',
    title: 'La lámina',
    device: 'An inkblot test. The card folds shut and opens on a new blot for every answer.',
    bestFor: ['psychology', 'dark-humor', 'satire'],
    styles: ['psychological-symbolism', 'editorial-illustration'],
    emotions: ['curiosity', 'laughter', 'discomfort'],
    images: false,
    uses: [],
    limits: { hook: 40, body: 56, close: 44, beats: 5 },
    pace: { lead: 0.1, gap: [0.5, 0.9, 1.5], turn: [0.8, 1.3, 2.2], tail: [2.6, 3.2, 5], cps: 14 },
    loop: true,
    narrated: true,
    props: [{ key: 'plate', type: 'string', default: 'Lámina IV', help: 'small label printed on the card' }],
    cues: (tl) => [
      { sound: 'room-tone', ...whole(tl), db: -40 },
      { sound: 'clock', ...whole(tl), db: -31 },
      ...beatsOf(tl).slice(1).filter((b) => b.text).map((b, i): Cue => ({ sound: 'paper-fold', at: b.start - 0.5, db: -13, seed: i })),
    ],
  },

  'museum-label': {
    id: 'museum-label',
    title: 'La cartela',
    device: 'A museum wall. The camera reads the label the way visitors do, and only then looks at the painting.',
    bestFor: ['satire', 'philosophy', 'dark-humor'],
    styles: ['dark-comedy', 'editorial-illustration'],
    emotions: ['laughter', 'reflection'],
    images: false,
    uses: [],
    limits: { hook: 48, body: 60, close: 44, beats: 5 },
    pace: { lead: 0.1, gap: [0.45, 0.8, 1.4], turn: [0.8, 1.3, 2.2], tail: [2.8, 3.4, 5], cps: 14 },
    loop: false,
    narrated: true,
    props: [{ key: 'painting', type: '"void" | "horizon" | "sitter"', default: 'sitter', help: 'void = an empty frame; horizon = a seascape; sitter = a portrait without a face' }],
    cues: (tl) => [
      { sound: 'gallery', ...whole(tl), db: -27 },
      { sound: 'heel', at: tl.duration * 0.3, db: -24, pan: -0.7, seed: 1 },
      { sound: 'heel', at: tl.duration * 0.3 + 0.55, db: -26, pan: -0.5, seed: 2 },
      { sound: 'heel', at: tl.duration * 0.3 + 1.1, db: -29, pan: -0.3, seed: 3 },
    ],
  },

  intertitle: {
    id: 'intertitle',
    title: 'El intertítulo',
    device: 'A silent film that nobody restored: title cards with gate weave, scratches and splices, and a moon that has seen everything.',
    bestFor: ['satire', 'dark-humor', 'relationships'],
    styles: ['documentary', 'dark-comedy', 'conversation'],
    emotions: ['laughter', 'surprise'],
    images: false,
    uses: [],
    limits: { hook: 48, body: 70, close: 48, beats: 6 },
    pace: { lead: 0.08, gap: [0.4, 0.65, 1.2], turn: [0.6, 1.0, 1.8], tail: [2.6, 3.2, 5], cps: 14 },
    loop: true,
    narrated: false,
    props: [{ key: 'studio', type: 'string', default: '', help: 'small imprint at the foot of each card' }],
    cues: (tl) => [
      { sound: 'projector', ...whole(tl), db: -25 },
      ...beatsOf(tl).slice(1).map((b, i): Cue => ({ sound: 'splice', at: b.start - 0.12, db: -16, seed: i })),
    ],
  },

  classifieds: {
    id: 'classifieds',
    title: 'Los anuncios por palabras',
    device: 'A macro glide over newsprint. Among the small ads, one tells the truth, and somebody circles it in pencil.',
    bestFor: ['satire', 'dark-humor', 'relationships'],
    styles: ['dark-comedy', 'visual-metaphor'],
    emotions: ['laughter', 'empathy'],
    images: false,
    uses: [],
    limits: { hook: 34, body: 64, close: 48, beats: 5 },
    pace: { lead: 0.1, gap: [0.4, 0.7, 1.3], turn: [0.7, 1.1, 2.0], tail: [2.8, 3.4, 5], cps: 14 },
    loop: false,
    narrated: false,
    props: [
      { key: 'paper', type: 'string', default: 'El Diario de Ayer', help: 'masthead printed above the ads' },
      { key: 'pencil', type: '"red" | "blue"', default: 'red', help: 'colour of the circle' },
    ],
    cues: (tl) => {
      const close = tl.beats[tl.beats.length - 1]!;
      return [
        { sound: 'room-tone', ...whole(tl), db: -38 },
        { sound: 'paper-slide', at: 0.0, dur: 0.9, db: -17 },
        { sound: 'pencil', at: close.end + 0.35, dur: 1.15, db: -12 },
      ];
    },
  },

  'night-train': {
    id: 'night-train',
    title: 'El tren',
    device: 'Dusk from a moving train. The telegraph wires rise and fall like breathing and the words stay on the glass while everything else leaves.',
    bestFor: ['nostalgia', 'relationships', 'philosophy'],
    styles: ['cinematic-photography', 'visual-metaphor'],
    emotions: ['nostalgia', 'reflection', 'empathy'],
    images: false,
    uses: [],
    limits: { hook: 46, body: 48, close: 40, beats: 5 },
    pace: { lead: 0.15, gap: [0.5, 0.9, 1.6], turn: [0.8, 1.4, 2.3], tail: [2.6, 3.2, 5], cps: 13 },
    loop: true,
    narrated: true,
    props: [],
    cues: (tl) => [{ sound: 'train', ...whole(tl), db: -21 }],
  },

  ...STORY_SETS,
};

/** When the match goes out: just before an off-screen last word, or after a written one has been read. */
export const matchOutAt = (tl: Timeline): number => {
  const c = tl.beats[tl.beats.length - 1]!;
  return c.text ? Math.min(c.end + 1.15, tl.duration - 1.6) : c.start - 0.62;
};

/** The chair rocks in the silence before the last line. Shared by picture and sound. */
export const WOBBLE = { rate: 7, decay: 2.1, angle: 0.13 } as const;
export const wobbleAt = (tl: Timeline): number => Math.max(tl.beats[tl.beats.length - 2]!.end + 0.08, tl.beats[tl.beats.length - 1]!.start - 1.15);

type ThemePlan = { templates: readonly TemplateId[]; moods: readonly MoodId[] };

/** Where to start for each theme. Sets that need pictures are only chosen when the story brings them. */
export const THEME_PLAN: Record<ThemeId, ThemePlan> = {
  'human-nature': { templates: ['blank-page', 'receipt', 'museum-label', 'cartoon', 'engraving'], moods: ['pulse', 'crooked-waltz'] },
  psychology: { templates: ['head-house', 'inkblot', 'blank-page', 'corridor', 'typewriter'], moods: ['pulse', 'cold-strings'] },
  philosophy: { templates: ['lighthouse', 'sunlit-room', 'match', 'engraving', 'museum-label'], moods: ['chamber', 'cold-strings'] },
  nostalgia: { templates: ['slides', 'sunlit-room', 'night-train', 'letter', 'table', 'photograph'], moods: ['felt-piano', 'chamber'] },
  relationships: { templates: ['chat', 'letter', 'fogged-window', 'rooftop-sign', 'table'], moods: ['duet', 'felt-piano'] },
  existentialism: { templates: ['match', 'photograph', 'corridor', 'lighthouse', 'engraving'], moods: ['cold-strings', 'pulse'] },
  satire: { templates: ['receipt', 'cartoon', 'museum-label', 'classifieds', 'intertitle', 'rooftop-sign'], moods: ['crooked-waltz', 'limping-march'] },
  'dark-humor': { templates: ['cartoon', 'typewriter', 'intertitle', 'inkblot', 'classifieds', 'match'], moods: ['limping-march', 'crooked-waltz'] },
  absurdity: { templates: ['cartoon', 'engraving', 'head-house', 'classifieds', 'inkblot'], moods: ['crooked-waltz', 'limping-march'] },
  aging: { templates: ['table', 'sunlit-room', 'letter', 'typewriter', 'slides'], moods: ['felt-piano', 'duet'] },
  childhood: { templates: ['slides', 'letter', 'night-train', 'photograph'], moods: ['felt-piano', 'chamber'] },
  mortality: { templates: ['cartoon', 'match', 'table', 'photograph', 'intertitle'], moods: ['cold-strings', 'limping-march'] },
};

/** Beds that stand for a place. An ambience chosen in the story replaces them. */
export const AMBIENCE_DB: Record<AmbienceId, number> = {
  'room-tone': -34, rain: -23, sea: -21, city: -27, corridor: -28, gallery: -27, projector: -26, train: -21, clock: -30, wind: -26, night: -28, party: -27, supermarket: -29, 'phone-line': -36,
};
