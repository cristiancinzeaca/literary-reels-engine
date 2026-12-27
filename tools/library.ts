/*
 * Writes the part of the library that comes out of this same program: every effect and every mood as a file,
 * drawings from the ink sets, and assets/library.json with the origin and the terms of each file.
 *
 *   npx tsx tools/library.ts            everything
 *   npx tsx tools/library.ts sounds music illustrations manifest
 *
 * The film engine does not need these copies of its sounds: it plays them from the code. They are here to be
 * listened to, reused elsewhere and replaced by better ones.
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { listAssets, readManifest, type LayerUse, type Provenance } from '../src/assets/library.ts';
import { fadeEdges } from '../src/audio/dsp.ts';
import { soundClip } from '../src/audio/foley.ts';
import { MOOD_NOTES, renderScore } from '../src/audio/score.ts';
import { writeWav } from '../src/audio/wav.ts';
import { AMBIENCES, MOODS, type AmbienceId } from '../src/core/schema.ts';
import { StorySchema, toReel } from '../src/core/story.ts';
import { resolveReel } from '../src/core/resolve.ts';
import { FOLEY_IDS } from '../src/core/templates.ts';
import { buildTimeline } from '../src/core/timeline.ts';
import { loadBrand, openShop, positionals, ROOT } from '../src/cli/shell.ts';
import { ffmpeg } from '../src/render/ffmpeg.ts';

const root = ROOT;
const out = (p: string) => path.join(root, 'assets', p);
const what = positionals;
const wants = (k: string) => !what.length || what.includes(k);
const brand = loadBrand();
const mp3 = async (wav: string, to: string, rate: string): Promise<void> => {
  mkdirSync(path.dirname(to), { recursive: true });
  await ffmpeg(['-y', '-v', 'error', '-i', wav, '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', rate, to]);
  rmSync(wav);
};

const SOUND_NOTES: Record<(typeof FOLEY_IDS)[number], string> = {
  'room-tone': 'the silence of a room', 'village-bell': 'a church bell far away', 'wood-knock': 'old wood settling', 'match-strike': 'a match catching', flame: 'a small flame', puff: 'a flame blown out',
  'type-key': 'typewriter, one key', 'type-space': 'typewriter, space bar', 'type-x': 'typewriter, striking out', 'type-return': 'typewriter, carriage return', 'type-bell': 'typewriter, bell at the margin',
  rain: 'rain against a window', 'glass-squeak': 'a finger on wet glass', 'car-pass': 'a car going by in the rain', sea: 'waves at night', beam: 'the lamp of a lighthouse turning', 'neon-buzz': 'neon tube humming', 'neon-strike': 'neon tube lighting up', 'switch-off': 'a sign going dark', city: 'a city from a rooftop',
  corridor: 'hum of an empty corridor', footstep: 'one step on a hard floor', 'paper-fold': 'a sheet being folded', gallery: 'the air of a museum', heel: 'a heel on marble', projector: 'film projector running', splice: 'a splice passing the gate', pencil: 'pencil on paper', 'paper-slide': 'paper sliding on a table', train: 'inside a night train', clock: 'a wall clock',
  wind: 'wind between trees', night: 'a quiet street at night', party: 'guests behind a door', supermarket: 'fridges and distant tills', 'phone-line': 'an open telephone line', 'phone-ring': 'an old telephone ringing', 'phone-pickup': 'the receiver being lifted', 'slide-change': 'slide projector, next picture', shutter: 'a camera shutter', pen: 'fountain pen on paper',
  'message-in': 'a message arrives', 'message-out': 'a message is sent', tap: 'a finger on a screen', vibrate: 'a telephone vibrating on wood', 'scanner-beep': 'supermarket till', 'receipt-print': 'a receipt being printed', 'paper-tear': 'paper torn off', doorbell: 'a two-tone doorbell', 'door-open': 'a door opening', 'door-close': 'a door closing', knock: 'three knocks on a door',
  plate: 'a plate set on a table', cutlery: 'cutlery', 'glass-clink': 'two glasses', 'chair-scrape': 'a chair on tiles', 'service-bell': 'the bell of a counter', 'washing-machine': 'a washing machine through the wall', drawer: 'a metal filing drawer', stairs: 'steps on a wooden staircase', 'low-hit': 'a low, soft blow', 'breath-in': 'someone about to speak',
};

if (wants('sounds')) {
  for (const id of FOLEY_IDS) {
    const bed = (AMBIENCES as readonly string[]).includes(id) || ['neon-buzz', 'flame', 'beam'].includes(id);
    const seconds = bed ? 14 : id === 'washing-machine' ? 6 : 1.2;
    const clip = soundClip(id, seconds, 2);
    const wav = path.join(root, '.cache', `lib-${id}.wav`);
    writeWav(wav, bed ? fadeEdges(clip, 0.4, 0.8) : clip);
    await mp3(wav, out(`sounds/${id}.mp3`), bed ? '112k' : '96k');
  }
  console.log(`${FOLEY_IDS.length} sounds`);
}

if (wants('music')) {
  // a story without words: the score breathes with scenes, so it needs some
  const reel = resolveReel(toReel(StorySchema.parse({ id: 'library-score', theme: 'philosophy', emotion: 'reflection', template: 'museum-label', hook: 'Uno, dos y tres.', scenes: ['Cuatro, cinco y seis.', 'Siete, ocho y nueve.', 'Diez, once y doce.', 'Trece y catorce.'].map((text) => ({ text, seconds: 7.5 })), close: { text: 'Quince.', seconds: 8 }, duration: { target: 44, max: 48 } })), brand);
  const tl = buildTimeline(reel, { seed: 11 });
  for (const mood of MOODS) {
    const wav = path.join(root, '.cache', `lib-${mood}.wav`);
    writeWav(wav, renderScore(mood, tl, 11));
    await mp3(wav, out(`music/${mood}.mp3`), '160k');
  }
  console.log(`${MOODS.length} pieces of ${tl.duration.toFixed(0)} s`);
}

const DRAWINGS: Record<string, { title: string; tags: string[]; story: Record<string, unknown> }> = {
  'ink-bench': { title: 'Two people on a park bench', tags: ['park', 'bench', 'ink'], story: { template: 'cartoon', options: { scene: 'bench', a: 'old-man', b: 'old-woman' } } },
  'ink-landing': { title: 'Someone at the door of a flat', tags: ['door', 'home', 'ink'], story: { template: 'cartoon', options: { scene: 'door', a: 'man', b: 'old-woman' } } },
  'ink-office': { title: 'A counter with its clerk', tags: ['office', 'desk', 'bureaucracy', 'ink'], story: { template: 'cartoon', options: { scene: 'desk', a: 'man', b: 'clerk' } } },
  'ink-bedroom': { title: 'A visit at the bedside', tags: ['bed', 'illness', 'ink'], story: { template: 'cartoon', options: { scene: 'bed', a: 'old-man', b: 'doctor' } } },
  'ink-island': { title: 'Company on a very small island', tags: ['island', 'sea', 'ink'], story: { template: 'cartoon', options: { scene: 'island', a: 'man', b: 'woman' } } },
  'ink-head': { title: 'A head built like a block of flats', tags: ['mind', 'house', 'ink'], story: { template: 'head-house', options: { rooms: ['entrance', 'washing-machine', 'furniture', 'archive', 'empty'] } } },
};
if (wants('illustrations')) {
  const { stage } = openShop();
  mkdirSync(out('illustrations'), { recursive: true });
  for (const [id, d] of Object.entries(DRAWINGS)) {
    const reel = resolveReel(toReel(StorySchema.parse({ id, theme: 'absurdity', emotion: 'curiosity', hook: { seconds: 3 }, scenes: ['—Hola.'], close: '—Adiós.', signature: false, ...d.story })), brand);
    const [png] = await stage.stills(reel, buildTimeline(reel, { seed: reel.seed }), [0], { scale: 1 });
    const tmp = path.join(root, '.cache', `${id}.png`);
    writeFileSync(tmp, png!);
    await ffmpeg(['-y', '-v', 'error', '-i', tmp, '-q:v', '3', out(`illustrations/${id}.jpg`)]);
    rmSync(tmp);
  }
  await stage.close();
  console.log(`${Object.keys(DRAWINGS).length} drawings`);
}

if (wants('manifest')) {
  const OWN = 'Own work made for this project: no third-party rights, may be published and redistributed with it';
  const BACKGROUNDS: Record<string, [string, string[]]> = {
    'phone-hall': ['A hallway with a telephone on a small table', ['home', 'night', 'telephone', 'nostalgia']], 'phone-close': ['The telephone, close', ['telephone', 'night']], 'phone-lit': ['The same telephone in the light of a door that has opened', ['telephone', 'door', 'light']],
    'slide-beach': ['A beach with toys and the shadow of whoever takes the photograph', ['beach', 'childhood', 'summer', 'shadow']], 'slide-birthday': ['A birthday cake and the shadow of whoever takes the photograph', ['birthday', 'childhood', 'home', 'shadow']], 'slide-snow': ['A snowman and the shadow of whoever takes the photograph', ['snow', 'winter', 'childhood', 'shadow']],
    'lost-counter': ['The counter of a lost property office', ['office', 'shelves', 'bureaucracy']], 'lost-bell': ['The bell on that counter', ['bell', 'office']], 'lost-aisle': ['An endless aisle of labelled shelves', ['shelves', 'archive', 'corridor']],
    'door-shore': ['A door standing alone on the shore', ['door', 'sea', 'surreal']], 'boat-dawn': ['A rowing boat tied to a post at dawn', ['boat', 'water', 'dawn']], 'swing-fog': ['An empty swing in the fog', ['swing', 'childhood', 'fog']], stairwell: ['A stairwell with one lit window', ['stairs', 'night']], 'bench-fog': ['A park bench in the fog', ['bench', 'park', 'fog']],
  };
  const FLAT: Record<string, [string, string[], LayerUse?]> = {
    'paper-rag': ['Rag paper', ['paper']], linen: ['Woven linen', ['cloth']], plaster: ['A cracked plaster wall', ['wall']], concrete: ['Concrete', ['wall', 'city']], newsprint: ['Newspaper, with the other side showing through', ['paper', 'press']], blackboard: ['A badly wiped blackboard', ['school', 'chalk']],
    'film-damage': ['Dust, hairs and scratches of an old print', ['film', 'archive'], { blend: 'screen', motion: 'jitter', amount: 0.7 }], 'light-leak-amber': ['Amber light through the back of a camera', ['light', 'warm'], { blend: 'screen', motion: 'drift', amount: 0.55 }], 'light-leak-rose': ['Rose light through the back of a camera', ['light'], { blend: 'screen', motion: 'drift', amount: 0.4 }],
    'window-light': ['Afternoon light through a window', ['light', 'home'], { blend: 'multiply', motion: 'still', amount: 0.75 }], 'leaf-shade': ['The shade of a tree', ['light', 'summer'], { blend: 'multiply', motion: 'drift', amount: 0.6 }], 'worn-edges': ['The edges of a photograph kept in a wallet', ['paper', 'archive'], { blend: 'multiply', motion: 'still', amount: 0.8 }], 'wet-glass': ['Drops on a window', ['rain'], { blend: 'screen', motion: 'still', amount: 0.6 }],
    'dust-motes': ['Dust floating in the light', ['dust', 'room'], { motion: 'rise', amount: 0.6 }], snow: ['Falling snow', ['snow', 'winter'], { motion: 'fall', amount: 0.85 }], embers: ['Sparks going up', ['fire'], { motion: 'rise', amount: 0.9 }], ash: ['Falling ash', ['fire', 'loss'], { motion: 'fall', amount: 0.8 }], bokeh: ['Street lamps out of focus', ['city', 'night'], { motion: 'drift', amount: 0.5 }],
    'coffee-ring': ['The ring a cup leaves', ['stain', 'paper'], { blend: 'multiply' }], 'ink-blots': ['Spilt ink', ['stain', 'ink'], { blend: 'multiply' }], postmark: ['A postmark that belongs to no post office', ['letter', 'stamp'], { blend: 'multiply' }], 'adhesive-tape': ['Yellowed adhesive tape', ['paper', 'archive'], { blend: 'over' }], 'pressed-fern': ['A fern dried between two pages', ['plant', 'memory'], { blend: 'multiply' }], thumbprint: ['A thumbprint', ['trace', 'ink'], { blend: 'multiply' }],
  };
  const FONTS: [RegExp, string, string, string][] = [
    [/^abril/, 'Abril Fatface', 'OFL-1.1', 'TypeTogether'], [/^cormorant/, 'Cormorant', 'OFL-1.1', 'Catharsis Fonts (Christian Thalmann)'], [/^ibarra/, 'Ibarra Real Nova', 'OFL-1.1', 'José María Ribagorda, Octavio Pardo'], [/^ibm-plex/, 'IBM Plex Mono', 'OFL-1.1', 'IBM'],
    [/^im-fell/, 'IM Fell DW Pica', 'OFL-1.1', 'Igino Marini'], [/^inter/, 'Inter', 'OFL-1.1', 'Rasmus Andersson'], [/^old-standard/, 'Old Standard TT', 'OFL-1.1', 'Alexey Kryukov'], [/^special-elite/, 'Special Elite', 'Apache-2.0', 'Astigmatic'],
  ];
  const old = readManifest(root).assets;
  const known: Record<string, Provenance> = {};
  for (const a of listAssets(root)) {
    const id = a.id;
    const flat = FLAT[id];
    let info: Provenance | undefined;
    if (a.kind === 'background' && BACKGROUNDS[id]) info = { title: BACKGROUNDS[id]![0], source: 'Modelled and rendered with Blender by tools/imagery/scenes.py', license: OWN, tags: BACKGROUNDS[id]![1] };
    else if (flat) info = { title: flat[0], source: 'Drawn by tools/imagery/surfaces.py', license: OWN, tags: flat[1], ...(flat[2] ? { use: flat[2] } : {}) };
    else if (a.kind === 'illustration' && DRAWINGS[id]) info = { title: DRAWINGS[id]!.title, source: 'Drawn by the ink sets of this engine (tools/library.ts)', license: OWN, tags: DRAWINGS[id]!.tags };
    else if (a.kind === 'sound' && id in SOUND_NOTES) info = { title: SOUND_NOTES[id as AmbienceId], source: 'Synthesised by src/audio/foley.ts and foley-stories.ts', license: OWN, tags: (AMBIENCES as readonly string[]).includes(id) ? ['ambience'] : ['effect'] };
    else if (a.kind === 'music' && id in MOOD_NOTES) info = { title: MOOD_NOTES[id as (typeof MOODS)[number]], source: 'Composed and synthesised by src/audio/score.ts', license: OWN, tags: ['score'] };
    else if (a.kind === 'font') {
      const f = FONTS.find(([re]) => re.test(id));
      if (f) info = { title: f[1], source: 'Google Fonts, through the fontsource packages', author: f[3], license: f[2], url: `https://fonts.google.com/specimen/${f[1].replace(/ /g, '+')}` };
    }
    if (info) known[id] = info;
    else if (old[id]) known[id] = old[id]!;
  }
  const assets = Object.fromEntries(Object.entries(known).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(out('library.json'), `${JSON.stringify({ $comment: 'Origin and terms of every file in assets/. Written by tools/library.ts and `npm run assets:add`. "use" says how an overlay is laid over a film unless the story says otherwise.', assets }, null, 2)}\n`);
  console.log(`${Object.keys(assets).length} entries${existsSync(out('fonts/licenses')) ? '' : ' (font licences are missing)'}`);
}
