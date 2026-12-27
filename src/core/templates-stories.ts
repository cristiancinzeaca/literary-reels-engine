import { chatPlan, letterPlan } from './plans.ts';
import { beatsOfReel } from './beats.ts';
import type { Timeline } from './timeline.ts';
import { rng } from './math.ts';
import type { Reel, TemplateId } from './schema.ts';
import type { Cue, TemplateMeta } from './templates.ts';

const whole = (tl: Timeline) => ({ at: 0, dur: tl.duration, bed: true });
const PHOTO_USES = ['image', 'camera', 'focus', 'transition'] as const;

type StoryTemplate = 'photograph' | 'slides' | 'chat' | 'cartoon' | 'head-house' | 'receipt' | 'letter' | 'blank-page' | 'engraving' | 'table';

export const CAST = ['old-man', 'old-woman', 'death', 'doctor', 'clerk', 'man', 'woman', 'child'] as const;
export type CastId = (typeof CAST)[number];
export const CARTOON_SCENES = ['door', 'bench', 'desk', 'bed', 'island'] as const;
export const ROOMS = ['entrance', 'boiler', 'washing-machine', 'furniture', 'archive', 'bath', 'party', 'empty', 'door'] as const;
export const GESTURES = ['still', 'tremble', 'fall', 'drift', 'sink', 'shrink', 'erase', 'crowd', 'whisper', 'tick'] as const;

/** The ten sets built around a way of telling: a photograph, a chat, a cartoon, a receipt... */
export const STORY_SETS: Record<StoryTemplate, TemplateMeta> = {
  photograph: {
    id: 'photograph', title: 'La fotografía',
    device: 'Cinematic stills with real depth: the camera moves through them, the focus travels, and the words stand inside the space, behind whatever is nearer.',
    bestFor: ['existentialism', 'nostalgia', 'mortality', 'philosophy', 'aging', 'childhood'], styles: ['cinematic-photography', 'analog-photography', 'documentary', 'narrative-twist', 'surreal'], emotions: ['surprise', 'nostalgia', 'empathy', 'curiosity'],
    images: 'required', uses: PHOTO_USES,
    limits: { hook: 48, body: 60, close: 44, beats: 8 }, pace: { lead: 0.25, gap: [0.45, 0.85, 1.6], turn: [0.9, 1.5, 2.6], tail: [2.8, 3.5, 5.5], cps: 13 }, loop: false, narrated: true,
    props: [
      { key: 'look', type: '"cinema" | "analog" | "noir" | "archive"', default: 'cinema', help: 'analog = faded seventies print; noir = black and white; archive = scratched documentary film' },
      { key: 'place', type: '"top" | "middle" | "low"', default: 'top', help: 'where the words stand' },
      { key: 'depth', type: 'number 0-1', default: '0.6', help: 'strength of the parallax' },
    ],
    cues: (tl, reel) => [{ sound: 'room-tone', ...whole(tl), db: -36 }, ...(reel.props.look === 'archive' ? [{ sound: 'projector', ...whole(tl), db: -30 } as Cue] : [])],
  },

  slides: {
    id: 'slides', title: 'Las diapositivas',
    device: 'The family slide projector: warm bulb, dust in the beam, a clunk between pictures. The camera can go back to a slide and find what nobody saw.',
    bestFor: ['nostalgia', 'childhood', 'aging'], styles: ['analog-photography', 'childhood-scene', 'narrative-twist'], emotions: ['nostalgia', 'realization', 'empathy'],
    images: 'required', uses: PHOTO_USES,
    limits: { hook: 44, body: 50, close: 34, beats: 8 }, pace: { lead: 0.25, gap: [0.5, 0.9, 1.6], turn: [0.9, 1.5, 2.6], tail: [2.8, 3.5, 5.5], cps: 13 }, loop: false, narrated: true,
    props: [{ key: 'place', type: '"top" | "middle" | "low"', default: 'top', help: 'where the words stand' }],
    cues: (tl, reel) => {
      const cues: Cue[] = [{ sound: 'projector', ...whole(tl), db: -33 }];
      let last = beatsOfReel(reel)[0]!.image;
      beatsOfReel(reel).forEach((b, i) => {
        if (i > 0 && b.image && (b.image !== last || b.transition === 'cut')) cues.push({ sound: 'slide-change', at: tl.beats[i]!.start - 0.46, db: -11, seed: i });
        last = b.image ?? last;
      });
      return cues;
    },
  },

  chat: {
    id: 'chat', title: 'La conversación',
    device: 'A phone lit in the dark. Messages are typed, regretted, deleted; the other side writes, stops, writes again. ~~Struck words~~ are typed and never sent.',
    bestFor: ['relationships', 'human-nature', 'satire', 'aging'], styles: ['conversation', 'narrative-twist', 'dark-comedy'], emotions: ['empathy', 'identification', 'laughter', 'curiosity'],
    images: false, uses: ['from', 'animation'], animations: ['typing', 'slow', 'instant', 'hesitate'],
    limits: { hook: 48, body: 70, close: 48, beats: 9 }, pace: { lead: 0.1, gap: [0.35, 0.7, 1.3], turn: [0.6, 1.1, 2], tail: [2.8, 3.6, 5.5], cps: 13 }, loop: false, narrated: false,
    props: [
      { key: 'contact', type: 'string', default: 'Mamá', help: 'name at the top of the conversation' },
      { key: 'time', type: 'string', default: '23:47', help: 'clock of the phone and of the first message' },
      { key: 'seen', type: 'string', default: 'en línea', help: 'line under the name while nobody is typing' },
    ],
    cues: (tl, reel, seed) => {
      const r = rng(seed + 3);
      const cues: Cue[] = [{ sound: 'night', ...whole(tl), db: -34 }];
      beatsOfReel(reel).forEach((b, i) => {
        const p = chatPlan(b, i, seed);
        const t = tl.beats[i]!.start;
        for (const k of p.keys) cues.push({ sound: 'tap', at: t + k.t, db: -25 + r.range(-3, 2), pan: r.range(-0.2, 0.2), seed: r.int(0, 5) });
        if (Number.isFinite(p.sentAt)) cues.push({ sound: p.mine ? 'message-out' : 'message-in', at: t + p.sentAt, db: i === 0 ? -24 : p.mine ? -19 : -14 });
      });
      return cues;
    },
  },

  cartoon: {
    id: 'cartoon', title: 'La viñeta',
    device: 'A gag cartoon drawn in ink that breathes: two characters, one situation, and a last line that turns it over.',
    bestFor: ['dark-humor', 'satire', 'absurdity', 'mortality', 'human-nature'], styles: ['cartoon', 'dark-comedy', 'conversation'], emotions: ['laughter', 'surprise', 'identification'],
    images: false, uses: ['from', 'animation'], animations: ['enter', 'leave', 'close-door', 'turn', 'note', 'ring', 'nod', 'freeze'],
    limits: { hook: 40, body: 48, close: 48, beats: 8 }, pace: { lead: 0.12, gap: [0.45, 0.8, 1.5], turn: [0.7, 1.15, 2], tail: [2.9, 3.6, 5.5], cps: 13 }, loop: false, narrated: false,
    props: [
      { key: 'scene', type: CARTOON_SCENES.map((x) => `"${x}"`).join(' | '), default: 'bench', help: 'door = a landing and a flat, cut open; bench = a park; desk = an office; bed = a bedroom; island = a very small island' },
      { key: 'a', type: CAST.map((x) => `"${x}"`).join(' | '), default: 'old-man', help: 'character on the left' },
      { key: 'b', type: 'same list, or "none"', default: 'death', help: 'character on the right' },
      { key: 'sign', type: 'string', default: '', help: 'door plate or desk sign, if the scene has one' },
    ],
    cues: (tl, reel) => {
      const scene = String(reel.props.scene ?? 'bench');
      const cues: Cue[] = [{ sound: scene === 'bench' ? 'wind' : scene === 'island' ? 'sea' : scene === 'desk' ? 'clock' : 'room-tone', ...whole(tl), db: scene === 'island' ? -25 : -33 }];
      beatsOfReel(reel).forEach((b, i) => {
        const t = tl.beats[i]!.start;
        if (b.animation === 'ring') cues.push({ sound: 'doorbell', at: t - 0.05, db: -13, pan: -0.3 });
        if (b.animation === 'close-door') cues.push({ sound: 'door-close', at: t + 0.35, db: -10 });
        if (b.animation === 'leave' || b.animation === 'enter') [0, 1, 2, 3].forEach((k) => cues.push({ sound: 'footstep', at: t + 0.1 + k * 0.34, db: -19 - k * 2.5, seed: k, pan: -0.3 }));
        if (b.animation === 'note') cues.push({ sound: 'paper-slide', at: t - 0.1, dur: 0.6, db: -11, pan: 0.1 });
      });
      return cues;
    },
  },

  'head-house': {
    id: 'head-house', title: 'La cabeza por dentro',
    device: 'A head cut open like a block of flats. The camera climbs one floor for each line; in every room something is going on.',
    bestFor: ['psychology', 'absurdity', 'human-nature'], styles: ['psychological-symbolism', 'editorial-illustration', 'surreal', 'narrative-twist'], emotions: ['identification', 'laughter', 'realization', 'discomfort'],
    images: false, uses: [],
    limits: { hook: 40, body: 44, close: 34, beats: 6 }, pace: { lead: 0.15, gap: [0.7, 1.05, 1.7], turn: [1.1, 1.6, 2.6], tail: [2.9, 3.6, 5.5], cps: 13 }, loop: false, narrated: true,
    props: [
      { key: 'rooms', type: `list of ${ROOMS.join(', ')}`, default: '["entrance", "boiler", "furniture", "archive", "door"]', help: 'five rooms, from the neck up. Scene 1 shows the whole head; from scene 2 on, one floor each' },
      { key: 'who', type: `"none" | ${CAST.map((x) => `"${x}"`).join(' | ')}`, default: 'none', help: 'who opens when the room is "door"' },
    ],
    cues: (tl, reel) => {
      const rooms = Array.isArray(reel.props.rooms) ? (reel.props.rooms as string[]) : [];
      const cues: Cue[] = [{ sound: 'room-tone', ...whole(tl), db: -35 }];
      tl.beats.forEach((b, i) => {
        if (i > 0) [0, 1, 2].forEach((k) => cues.push({ sound: 'stairs', at: b.start - 0.95 + k * 0.27, db: -22, seed: i * 3 + k, pan: k % 2 ? 0.15 : -0.15 }));
        const room = rooms[i];
        const len = b.until - b.start;
        if (room === 'washing-machine') cues.push({ sound: 'washing-machine', at: b.start - 0.3, dur: len + 0.2, db: -20, pan: 0.2 });
        if (room === 'archive') cues.push({ sound: 'drawer', at: b.start + 0.4, db: -18, pan: 0.2 });
        if (room === 'furniture') [0, 0.8].forEach((d, k) => cues.push({ sound: 'chair-scrape', at: b.start + 0.1 + d, db: -15 - k * 3, pan: 0.25, seed: k }));
        if (room === 'party') cues.push({ sound: 'party', at: b.start - 0.4, dur: len + 0.4, db: -22 });
        if (room === 'boiler') cues.push({ sound: 'corridor', at: b.start - 0.4, dur: len + 0.4, db: -24 });
        if (room === 'door') cues.push({ sound: 'knock', at: b.start - 0.62, db: -11, pan: 0.1 }, { sound: 'door-open', at: b.start + 0.15, db: -16, pan: 0.1 });
      });
      return cues;
    },
  },

  receipt: {
    id: 'receipt', title: 'El tique',
    device: 'A till prints the receipt of a life, line by line. Write each line as "CONCEPT | PRICE".',
    bestFor: ['satire', 'human-nature', 'aging', 'relationships'], styles: ['dark-comedy', 'visual-metaphor', 'narrative-twist'], emotions: ['laughter', 'identification', 'discomfort', 'realization'],
    images: false, uses: [],
    limits: { hook: 30, body: 42, close: 40, beats: 9 }, pace: { lead: 0.12, gap: [0.35, 0.6, 1.1], turn: [0.6, 1.0, 1.9], tail: [2.9, 3.6, 5.5], cps: 12 }, loop: false, narrated: false,
    props: [
      { key: 'shop', type: 'string', default: 'GRACIAS POR SU VISITA', help: 'printed at the head of the paper' },
      { key: 'date', type: 'string', default: '', help: 'second line of the head' },
    ],
    cues: (tl, reel) => [
      { sound: 'supermarket', ...whole(tl), db: -31 },
      ...tl.beats.filter((b) => b.text).flatMap((b, i): Cue[] => [{ sound: 'receipt-print', at: b.start - 0.12, dur: 0.42 + 0.012 * b.text.length, db: -15, seed: i }, ...(b.role === 'close' ? [] : [{ sound: 'scanner-beep', at: b.start - 0.2, db: -20, pan: -0.25 } as Cue])]),
      ...(beatsOfReel(reel).at(-1)!.animation === 'tear' ? [{ sound: 'paper-tear', at: tl.beats.at(-1)!.end + 0.5, db: -12 } as Cue] : []),
    ],
  },

  letter: {
    id: 'letter', title: 'La carta a mano',
    device: 'A hand writes, live, stroke by stroke. ~~Struck words~~ are written, reconsidered and crossed out.',
    bestFor: ['relationships', 'nostalgia', 'aging', 'childhood'], styles: ['handwritten', 'narrative-twist'], emotions: ['empathy', 'nostalgia', 'realization'],
    images: false, uses: [],
    limits: { hook: 24, body: 34, close: 36, beats: 6 }, pace: { lead: 0.1, gap: [0.35, 0.6, 1.1], turn: [0.7, 1.1, 2], tail: [2.8, 3.5, 5.5], cps: 13 }, loop: false, narrated: false,
    props: [
      { key: 'hand', type: '"elegant" | "school" | "quick" | "print"', default: 'elegant', help: 'whose handwriting: school = the cursive learnt at six' },
      { key: 'paper', type: '"cream" | "squared" | "lined" | "note"', default: 'cream', help: 'note = a page held to the fridge by a magnet' },
      { key: 'ink', type: '"blue" | "black" | "red"', default: 'blue', help: '' },
      { key: 'layout', type: '"letter" | "list"', default: 'letter', help: 'list = one item per line, as in a shopping list' },
    ],
    cues: (tl, reel, seed) => {
      const cues: Cue[] = [{ sound: String(reel.props.paper) === 'note' ? 'corridor' : 'clock', ...whole(tl), db: String(reel.props.paper) === 'note' ? -34 : -33 }];
      beatsOfReel(reel).forEach((b, i) => {
        if (!b.text) return;
        const p = letterPlan(reel, b, i, seed);
        const k = p.duration > 0 ? tl.beats[i]!.write / p.duration : 1;
        // one scratch per word keeps the pen alive without a cue per stroke
        for (const w of p.words) cues.push({ sound: 'pen', at: tl.beats[i]!.start + w.t0 * k, dur: Math.max(0.08, (w.t1 - w.t0) * k * (w.struck ? 0.7 : 1)), db: -19, pan: -0.25 + (w.x / 820) * 0.5, seed: i * 20 + w.line });
        for (const s of p.strokes.filter((x) => x.strike)) cues.push({ sound: 'pen', at: tl.beats[i]!.start + s.t0 * k, dur: Math.max(0.12, (s.t1 - s.t0) * k), db: -13, seed: 90 + i });
      });
      return cues;
    },
  },

  'blank-page': {
    id: 'blank-page', title: 'La página en blanco',
    device: 'Only type on an empty page. The letters behave like somebody who is lying: they tremble, sink, fall or shrink while they say the opposite.',
    bestFor: ['psychology', 'human-nature', 'relationships', 'existentialism'], styles: ['minimal-typography', 'psychological-symbolism', 'dark-comedy'], emotions: ['identification', 'laughter', 'discomfort'],
    images: false, uses: ['animation'], animations: GESTURES,
    limits: { hook: 40, body: 44, close: 32, beats: 7 }, pace: { lead: 0.1, gap: [0.45, 0.8, 1.5], turn: [0.8, 1.3, 2.4], tail: [2.8, 3.6, 5.5], cps: 13 }, loop: true, narrated: false,
    props: [{ key: 'page', type: '"white" | "black" | "red"', default: 'white', help: 'colour of the page' }],
    cues: (tl, reel) => {
      const cues: Cue[] = [{ sound: 'room-tone', ...whole(tl), db: -36 }];
      beatsOfReel(reel).forEach((b, i) => {
        if (b.animation === 'fall') cues.push({ sound: 'tap', at: tl.beats[i]!.end + 0.62, db: -15, seed: 3 });
        if (b.animation === 'tick') cues.push({ sound: 'clock', at: tl.beats[i]!.start, dur: Math.max(1, tl.beats[i]!.until - tl.beats[i]!.start), db: -22 });
      });
      return cues;
    },
  },

  engraving: {
    id: 'engraving', title: 'El grabado',
    device: 'Any picture becomes a nineteenth-century engraving. The lines are cut while you read, and the light moves over the plate.',
    bestFor: ['philosophy', 'absurdity', 'existentialism', 'human-nature'], styles: ['editorial-illustration', 'surreal', 'visual-metaphor'], emotions: ['curiosity', 'reflection', 'realization'],
    images: 'required', uses: PHOTO_USES,
    limits: { hook: 44, body: 54, close: 40, beats: 7 }, pace: { lead: 0.15, gap: [0.5, 0.9, 1.6], turn: [0.9, 1.4, 2.4], tail: [2.8, 3.5, 5.5], cps: 13 }, loop: false, narrated: true,
    props: [{ key: 'accent', type: 'hex colour', default: '', help: 'one colour for the light in the picture, e.g. "#c8452c"' }, { key: 'place', type: '"top" | "low"', default: 'top', help: 'where the caption is printed' }],
    cues: (tl) => [{ sound: 'room-tone', ...whole(tl), db: -36 }, { sound: 'pencil', at: 0.05, dur: 1.7, db: -21 }],
  },

  table: {
    id: 'table', title: 'La mesa',
    device: 'A dining table seen from above. The number of places changes from line to line, and that is the whole story.',
    bestFor: ['nostalgia', 'aging', 'relationships', 'mortality'], styles: ['visual-metaphor', 'cinematic-photography', 'narrative-twist'], emotions: ['empathy', 'nostalgia', 'realization'],
    images: false, uses: [],
    limits: { hook: 40, body: 44, close: 46, beats: 7 }, pace: { lead: 0.15, gap: [0.7, 1.05, 1.8], turn: [1.0, 1.5, 2.6], tail: [2.9, 3.6, 5.5], cps: 13 }, loop: false, narrated: true,
    props: [
      { key: 'places', type: 'list of numbers', default: '[8, 6, 4, 2, 1]', help: 'plates on the table in each scene (up to 12)' },
      { key: 'last', type: '"plate" | "child" | "empty"', default: 'plate', help: 'the plate that arrives in the last scene: child = a small plastic one; empty = laid for somebody who is not there' },
      { key: 'cloth', type: '"white" | "red" | "wood"', default: 'white', help: '' },
    ],
    cues: (tl, reel) => {
      const n = placesOf(reel);
      const cues: Cue[] = [{ sound: (n[0] ?? 0) > 5 ? 'party' : 'room-tone', at: 0, dur: Math.max(2, (tl.beats[1]?.start ?? 3) + 0.4), db: -26, bed: true }, { sound: 'clock', ...whole(tl), db: -34 }];
      tl.beats.forEach((_, i) => {
        if (!i) return;
        const at = tl.beats[i]!.start - 0.55;
        const d = (n[i] ?? 0) - (n[i - 1] ?? 0);
        if (d < 0) for (let k = 0; k < Math.min(4, -d); k++) cues.push({ sound: 'plate', at: at + k * 0.13, db: -17 - k * 2, seed: i * 5 + k, pan: k % 2 ? 0.35 : -0.35 });
        if (d > 0) cues.push({ sound: 'plate', at: at + 0.5, db: -10, seed: 41 });
      });
      return cues;
    },
  },
};

/** Plates laid in each scene; the last number repeats if the list is short. */
export const placesOf = (reel: Reel): number[] => {
  const raw = Array.isArray(reel.props.places) ? (reel.props.places as number[]) : [8, 6, 4, 2, 1];
  const beats = beatsOfReel(reel).length;
  return Array.from({ length: beats }, (_, i) => Math.max(0, Math.min(12, Math.round(Number(raw[Math.min(i, raw.length - 1)] ?? 1)))));
};

export const isStorySet = (t: TemplateId): t is StoryTemplate => t in STORY_SETS;
