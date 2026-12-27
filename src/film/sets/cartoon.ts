import { clamp, drift, easeInOut, easeOut, lerp, noise1, rng, smoothstep } from '../../core/math.ts';
import { CARTOON_SCENES, CAST, type CastId } from '../../core/templates-stories.ts';
import { beatsOfReel, type TimelineBeat } from '../../core/timeline.ts';
import { STOCK } from '../gl/pipeline.ts';
import { isShown, paintWords } from '../type/layout.ts';
import { figure, WASH, type Arm, type Pose } from './cast.ts';
import { keyOf, pageAlpha, pages, wordIn } from './common.ts';
import { Ink, INK_SCENE, type P } from './ink.ts';
import type { SetModule } from './types.ts';

/*
 * One situation, two people, a brush. Characters only do what a gag needs: arrive, wait, look over
 * their shoulder, leave. The line under discussion points at whoever is saying it.
 */
const SCENE = INK_SCENE + /* glsl */ `vec3 scene(vec2 px,inout float mask){return inkPage(px,mask);}`;
const GROUND = 1520;
type SceneId = (typeof CARTOON_SCENES)[number];

type Stage = { a: Pose; b: Pose | null; back: (ink: Ink, s: State) => void; front?: (ink: Ink, s: State) => void };
type State = { t: number; door: number; note: number; sign: string; r: (n: number) => number };

const room = (ink: Ink, y = GROUND) => {
  ink.line([[-20, y], [300, y + 3], [760, y - 2], [1100, y + 2]], 6, { press: 'even' });
  ink.hatch([[-20, y + 6], [1100, y + 6], [1100, y + 60], [-20, y + 60]], { angle: 0.12, gap: 17, w: 2.2, straight: true });
};

const STAGES: Record<SceneId, Stage> = {
  door: {
    a: { x: 270, y: GROUND, face: 1, arm: 'board', height: 640 },
    b: { x: 742, y: GROUND - 6, face: -1, arm: 'down', height: 640 },
    back: (ink, s) => {
      const y = GROUND;
      // landing: skirting, a lamp, the lift that never works
      ink.shape([[-30, -30], [1110, -30], [1110, y], [-30, y]], { fill: WASH.light, line: 0, straight: true });
      ink.line([[-20, y - 58], [470, y - 56]], 4, { press: 'even' });
      ink.line([[1010, y - 57], [1100, y - 58]], 4, { press: 'even' });
      room(ink, y);
      // inside: warm, small, somebody else's life
      ink.shape([[532, 742], [952, 742], [952, y - 4], [532, y - 4]], { fill: WASH.white, line: 0, straight: true });
      ink.line([[540, y - 70], [950, y - 70]], 3, { press: 'even', color: WASH.mid });
      ink.shape([[572, 838], [668, 838], [668, 954], [572, 954]], { fill: WASH.light, line: 4.4, straight: true });
      ink.line([[588, 930], [612, 892], [630, 916], [654, 878]], 3.4);
      ink.line([[884, 742], [884, 800]], 3, { press: 'even' });
      ink.shape([[846, 846], [862, 800], [906, 800], [922, 846]], { fill: WASH.red, line: 4, straight: true });
      // frame
      ink.shape([[500, 712], [984, 712], [984, y], [952, y], [952, 742], [532, 742], [532, y], [500, y]], { fill: WASH.wood, line: 6, straight: true });
      // bell and plate
      ink.oval(436, 1010, 15, 15, { fill: WASH.white, line: 4.4 });
      ink.dot(436, 1010, 5.5);
      if (s.sign) {
        ink.shape([[334, 916], [484, 914], [484, 972], [334, 974]], { fill: WASH.wood, line: 4.4, straight: true });
        ink.text(s.sign, 409, 945, 31, { max: 136 });
      }
      ink.shape([[560, y - 3], [930, y - 3], [962, y + 34], [520, y + 34]], { fill: WASH.mid, line: 4.6, straight: true });
    },
    front: (ink, s) => {
      const y = GROUND;
      const o = s.door; // 1 open, 0 shut
      // the leaf swings towards us from the right-hand jamb
      const x0 = 952;
      const x1 = lerp(532, 1016, easeInOut(o));
      const k = Math.sin(Math.PI * clamp(o)) * 46 + o * 26;
      if (o < 0.985) {
        const leaf: P[] = [[x0, 742], [x1, 742 - k], [x1, y - 4 + k], [x0, y - 4]];
        ink.shape(leaf, { fill: WASH.mid, line: 6, straight: true });
        const at = (u: number, v: number): P => [lerp(x0, x1, u), lerp(lerp(742, 742 - k, u), lerp(y - 4, y - 4 + k, u), v)];
        for (const [v0, v1] of [[0.07, 0.42], [0.52, 0.93]] as const) ink.shape([at(0.14, v0), at(0.86, v0), at(0.86, v1), at(0.14, v1)], { line: 3.6, straight: true });
        ink.oval(...at(0.9, 0.52), 11, 11, { fill: WASH.wood, line: 4 });
        if (o < 0.05) {
          ink.oval(742, 962, 11, 11, { fill: WASH.white, line: 3.6 });
          ink.dot(742, 962, 4);
        }
      }
      if (s.note > 0) {
        // a hand that needs no introduction leaves the usual slip
        const u = easeOut(clamp(s.note * 1.5), 3);
        const away = smoothstep(0.62, 1, s.note);
        const nx = lerp(-160, 742, u), ny = lerp(1180, 1112, u);
        ink.shape([[nx - 74, ny - 60], [nx + 72, ny - 66], [nx + 78, ny + 58], [nx - 70, ny + 64]], { fill: '#e9d27c', line: 4.6, straight: true });
        for (const k2 of [-28, -4, 20]) ink.line([[nx - 50, ny + k2], [nx + (k2 === 20 ? 10 : 52), ny + k2 - 3]], 3.4);
        const hx = lerp(nx - 60, -360, away), hy = ny - 40 + away * 60;
        if (away < 0.99) {
          ink.shape([[hx - 520, hy - 92], [hx - 70, hy - 54], [hx - 60, hy + 34], [hx - 520, hy + 86]], { fill: WASH.black, line: 5 });
          for (const [dx, dy] of [[36, -26], [48, -8], [46, 10], [34, 26]] as const) {
            ink.line([[hx - 40, hy + dy * 0.5], [hx + dx, hy + dy]], 13, { press: 'even' });
            ink.line([[hx - 40, hy + dy * 0.5], [hx + dx, hy + dy]], 6.5, { press: 'even', color: WASH.white });
          }
          ink.oval(hx - 48, hy, 30, 28, { fill: WASH.white, line: 4.6 });
        }
      }
    },
  },
  bench: {
    a: { x: 350, y: 1330, face: 1, sit: true, arm: 'lap', height: 640 },
    b: { x: 730, y: 1330, face: -1, sit: true, arm: 'lap', height: 640, scythe: true },
    back: (ink, s) => {
      ink.shape([[-30, 1190], [190, 1150], [420, 1172], [700, 1140], [930, 1168], [1110, 1150], [1110, 1530], [-30, 1530]], { fill: WASH.light, line: 0 });
      ink.line([[-20, 1186], [190, 1150], [420, 1172], [700, 1140], [930, 1168], [1100, 1150]], 3.4);
      // a tree older than both
      const sway = 5 * Math.sin(s.t * 0.9);
      ink.shape([[905, 1500], [930, 1180], [900, 940], [960, 940], [985, 1180], [1010, 1500]], { fill: WASH.mid, line: 6 });
      ink.shape([[800 + sway, 960], [760 + sway, 820], [850 + sway, 700], [960 + sway, 668], [1080 + sway, 720], [1130, 860], [1080, 980], [950, 1000]], { fill: WASH.dark, line: 6 });
      ink.hatch([[800 + sway, 960], [780 + sway, 830], [860 + sway, 740], [960, 860], [950, 1000]], { angle: 0.7, gap: 12 });
      ink.line([[60, 1440], [540, 1444], [1040, 1438]], 3, { press: 'even', color: WASH.mid });
      room(ink);
      // bench
      for (const y of [1150, 1196, 1242]) ink.shape([[150, y], [930, y - 2], [930, y + 30], [150, y + 32]], { fill: WASH.wood, line: 5, straight: true });
      for (const x of [196, 884]) ink.shape([[x - 12, 1140], [x + 12, 1140], [x + 14, 1510], [x - 14, 1510]], { fill: WASH.black, line: 3, straight: true });
      ink.shape([[128, 1326], [952, 1324], [968, 1362], [112, 1364]], { fill: WASH.wood, line: 6, straight: true });
    },
    front: (ink, s) => {
      // pigeons: the only audience
      [[520, 1492, 1], [598, 1510, -1], [150, 1506, 1]].forEach(([x, y, f], i) => {
        const p = Math.max(0, Math.sin(s.t * (1.7 + i * 0.4) + i * 2)) > 0.86 ? 1 : 0;
        const q = f as number;
        ink.shape([[x! - q * 34, y! - 14], [x! - q * 8, y! - 40], [x! + q * 20, y! - 34], [x! + q * 24, y! - 12], [x!, y! - 4]], { fill: WASH.mid, line: 4 });
        ink.oval(x! + q * (26 + p * 6), y! - 48 + p * 34, 11, 10, { fill: WASH.mid, line: 3.6 });
        ink.line([[x! + q * (35 + p * 6), y! - 47 + p * 36], [x! + q * (46 + p * 4), y! - 43 + p * 40]], 4);
        ink.line([[x!, y! - 6], [x! - 2, y! + 6]], 3);
      });
    },
  },
  desk: {
    a: { x: 236, y: 1300, face: 1, sit: true, arm: 'lap', height: 620 },
    b: { x: 800, y: 1236, face: -1, sit: true, arm: 'lap', height: 640 },
    back: (ink, s) => {
      ink.shape([[-30, -30], [1110, -30], [1110, GROUND], [-30, GROUND]], { fill: WASH.light, line: 0, straight: true });
      room(ink);
      ink.oval(540, 806, 62, 62, { fill: WASH.white, line: 6 });
      const m = s.t * 0.105, hh = 2.2;
      ink.line([[540, 806], [540 + 28 * Math.sin(hh), 806 - 28 * Math.cos(hh)]], 6);
      ink.line([[540, 806], [540 + 46 * Math.sin(m), 806 - 46 * Math.cos(m)]], 4);
      ink.shape([[900, 706], [1032, 704], [1034, 868], [902, 870]], { fill: WASH.white, line: 5, straight: true });
      for (const y of [748, 776, 804]) ink.line([[922, y], [1010, y - 2]], 2.8);
      ink.oval(986, 842, 12, 12, { fill: WASH.red, line: 3 });
      // chairs
      ink.shape([[122, 1010], [160, 1006], [172, 1312], [130, 1314]], { fill: WASH.wood, line: 5, straight: true });
      ink.shape([[128, 1302], [330, 1300], [330, 1330], [128, 1334]], { fill: WASH.wood, line: 5, straight: true });
      for (const x of [146, 314]) ink.line([[x, 1330], [x, 1512]], 11, { press: 'even' });
      ink.shape([[884, 890], [948, 900], [952, 1420], [880, 1420]], { fill: WASH.dark, line: 5 });
    },
    front: (ink, s) => {
      ink.shape([[452, 1168], [1030, 1166], [1040, 1200], [444, 1202]], { fill: WASH.wood, line: 6, straight: true });
      ink.shape([[484, 1202], [1002, 1202], [1002, 1512], [484, 1512]], { fill: WASH.wood, line: 6, straight: true });
      ink.hatch([[492, 1208], [640, 1208], [640, 1506], [492, 1506]], { angle: 1.35, gap: 13, w: 2.2, straight: true });
      if (s.sign) {
        ink.shape([[520, 1112], [742, 1110], [754, 1166], [508, 1168]], { fill: WASH.white, line: 5, straight: true });
        ink.text(s.sign, 631, 1140, 32, { max: 214 });
      }
      for (const k of [0, 9, 18]) ink.shape([[856, 1160 - k], [976, 1158 - k], [980, 1166 - k], [852, 1168 - k]], { fill: WASH.white, line: 2.8, straight: true });
    },
  },
  bed: {
    a: { x: 300, y: 1262, face: 1, sit: true, arm: 'lap', height: 620 },
    b: { x: 850, y: 1300, face: -1, sit: true, arm: 'lap', height: 640 },
    back: (ink) => {
      ink.shape([[-30, -30], [1110, -30], [1110, GROUND], [-30, GROUND]], { fill: WASH.light, line: 0, straight: true });
      ink.shape([[640, 690], [880, 690], [880, 960], [640, 960]], { fill: '#3a3a40', line: 6, straight: true });
      ink.oval(800, 772, 34, 34, { fill: WASH.white, line: 0 });
      ink.line([[760, 692], [760, 958]], 6, { press: 'even' });
      ink.line([[642, 824], [878, 824]], 6, { press: 'even' });
      room(ink);
      ink.shape([[60, 880], [112, 868], [126, 1440], [66, 1440]], { fill: WASH.wood, line: 6 });
      ink.shape([[120, 1030], [250, 1010], [286, 1110], [250, 1240], [124, 1240]], { fill: WASH.white, line: 5 });
      ink.shape([[792, 1294], [962, 1292], [962, 1322], [792, 1326]], { fill: WASH.wood, line: 5, straight: true });
      for (const x of [812, 946]) ink.line([[x, 1322], [x, 1512]], 11, { press: 'even' });
      ink.shape([[934, 990], [968, 986], [972, 1300], [940, 1302]], { fill: WASH.wood, line: 5, straight: true });
    },
    front: (ink, s) => {
      const b = 5 * Math.sin(s.t * 1.5);
      const quilt: P[] = [[150, 1236], [330, 1190 - b], [470, 1168 - b], [610, 1212], [690, 1226], [700, 1424], [120, 1424]];
      ink.shape(quilt, { fill: WASH.light, line: 6 });
      ink.hatch(quilt, { angle: 1.1, gap: 26, w: 2.4 });
      ink.line([[150, 1262], [330, 1216 - b], [470, 1196 - b], [610, 1238], [694, 1250]], 4);
      ink.shape([[676, 1120], [724, 1112], [736, 1440], [680, 1440]], { fill: WASH.wood, line: 6 });
      for (const x of [96, 706]) ink.line([[x, 1430], [x, 1514]], 15, { press: 'even' });
    },
  },
  island: {
    a: { x: 356, y: 1322, face: 1, sit: true, arm: 'lap', height: 540 },
    b: { x: 716, y: 1322, face: -1, sit: true, arm: 'lap', height: 540 },
    back: (ink, s) => {
      ink.oval(188, 768, 62, 62, { fill: WASH.red, line: 0 });
      ink.line([[-20, 1160], [360, 1158], [740, 1161], [1100, 1158]], 3.6, { press: 'even' });
      for (let i = 0; i < 9; i++) {
        const x = ((i * 137 + s.t * 16) % 1240) - 80, y = 1200 + ((i * 71) % 330);
        ink.line([[x, y], [x + 26, y - 9], [x + 54, y], [x + 84, y - 8], [x + 108, y]], 3);
      }
      const w = 9 * Math.sin(s.t * 1.1);
      ink.shape([[500, 1330], [520, 1100], [560 + w * 0.5, 880], [592 + w * 0.5, 884], [556, 1106], [552, 1330]], { fill: WASH.wood, line: 5.6 });
      for (const [dx, dy] of [[-210, 30], [-160, -90], [-20, -130], [130, -96], [200, 26]] as const) {
        const cx = 576 + w * 0.6, cy = 880;
        ink.shape([[cx, cy], [cx + dx * 0.5 + w, cy + dy * 0.9 - 30], [cx + dx + w, cy + dy + 34], [cx + dx * 0.55 + w, cy + dy * 0.6 + 14]], { fill: WASH.dark, line: 4.6 });
      }
      ink.shape([[100, 1440], [230, 1352], [420, 1316], [660, 1314], [850, 1350], [980, 1440], [780, 1478], [320, 1480]], { fill: WASH.white, line: 6 });
      ink.hatch([[120, 1446], [300, 1380], [780, 1380], [960, 1446], [780, 1478], [320, 1480]], { angle: 0.05, gap: 18, w: 2.2 });
    },
  },
};

export const cartoon: SetModule = {
  fonts: ['ibarra'],
  build: ({ reel, tl, seed }) => {
    const beats = beatsOfReel(reel);
    const id = ((CARTOON_SCENES as readonly string[]).includes(String(reel.props.scene)) ? reel.props.scene : 'bench') as SceneId;
    const stage = STAGES[id];
    const cast = (v: unknown, d: CastId): CastId => ((CAST as readonly string[]).includes(String(v)) ? (v as CastId) : d);
    const A = cast(reel.props.a, 'old-man');
    const alone = reel.props.b === 'none';
    const B = cast(reel.props.b, 'death');
    const k = reel.textScale;
    const box = { x: 78, y: 288, w: 924, h: 330 };
    const blocks = pages(tl, box, { face: { font: 'ibarra', weight: 700 }, min: 78 * k, max: 122 * k, align: 'center', valign: 'middle', leading: 1.02, maxLines: 3 });
    const at = (i: number): TimelineBeat => tl.beats[i]!;
    const when = (a: string) => beats.map((b, i) => ({ b, i })).filter((x) => x.b.animation === a);
    const r = rng(seed + 17);
    const blinks = [0, 1].map(() => {
      const out: number[] = [];
      for (let t = r.range(0.6, 2); t < tl.duration; t += r.range(1.4, 4.2)) out.push(t);
      return out;
    });
    const blink = (who: 0 | 1, t: number) => blinks[who]!.some((x) => t >= x && t < x + 0.13) ? 1 : 0;

    /** Who says each line. Without "from", a line with a dialogue dash belongs to whoever did not speak last; without a dash it is a caption, and nobody opens the mouth. */
    const voices: ('a' | 'b' | 'off' | null)[] = [];
    beats.forEach((b, i) => {
      const last = voices.slice(0, i).filter((v) => v === 'a' || v === 'b').at(-1);
      voices.push(!b.text ? null : b.from === 'a' || b.from === 'b' || b.from === 'off' ? b.from : /^[—–]/.test(b.text) ? (last === 'a' && !alone ? 'b' : 'a') : null);
    });

    const speaking = (who: 'a' | 'b', t: number): number => {
      const i = tl.beats.findIndex((b) => t >= b.start - 0.05 && t < Math.min(b.end, b.start + 0.5 + b.text.length * 0.055));
      if (i < 0 || voices[i] !== who) return 0;
      return clamp(0.5 + 0.7 * Math.sin(t * 21) * Math.sin(t * 8.3 + 1));
    };

    /** The door is open unless the story rings, shuts or leaves something behind. */
    const doorAt = (t: number): number => {
      if (id !== 'door') return 1;
      let v = when('ring').some((x) => x.i === 0) ? smoothstep(at(0).start + 0.5, at(0).start + 0.95, t) : 1;
      for (const x of when('close-door')) v *= 1 - smoothstep(at(x.i).start + 0.05, at(x.i).start + 0.45, t);
      return v;
    };
    const walk = (who: 'a' | 'b', t: number): number => {
      // how far out of the frame somebody is: 0 = in place, 1 = gone
      let out = 0;
      beats.forEach((b, i) => {
        if ((b.from ?? 'a') !== who) return;
        if (b.animation === 'leave') out = Math.max(out, easeInOut(clamp((t - at(i).start) / 1.5)));
        if (b.animation === 'enter') out = Math.max(out, 1 - easeInOut(clamp((t - at(i).start + 0.9) / 1.3)));
      });
      return out;
    };
    const turned = (t: number): boolean => {
      // looks inside while somebody off the picture is talking
      const i = tl.beats.findIndex((b) => t >= b.start - 0.1 && t < b.until - 0.1);
      const prev = beats[i - 1];
      return i >= 0 && (beats[i]!.animation === 'turn' || beats[i]!.from === 'off' || (prev?.from === 'off' && beats[i]!.from === 'b'));
    };
    const moods = (who: 'a' | 'b', t: number): number => {
      const i = Math.max(0, tl.beats.findLastIndex((b) => t >= b.start - 0.1));
      const b = beats[i]!;
      const other = voices[i] != null && voices[i] !== who;
      return b.animation === 'freeze' ? 0.9 : other && t > at(i).end - 0.2 ? 0.55 : id === 'door' && who === 'b' && i === 0 ? 0.8 : 0;
    };

    const paint = (ctx: CanvasRenderingContext2D, t: number, boil: number) => {
      const ink = new Ink(ctx, seed % 997, boil);
      const note = when('note')[0];
      const s: State = { t, door: doorAt(t), note: note ? clamp((t - at(note.i).start + 0.35) / 1.7) : 0, sign: String(reel.props.sign ?? ''), r: (n) => noise1(n, seed) };
      stage.back(ink, s);
      const pose = (who: 'a' | 'b', base: Pose, other: boolean): Pose => {
        const out = walk(who, t);
        const step = out > 0 && out < 1 ? Math.abs(Math.sin(t * 9)) * 9 : 0;
        const dir = base.x < 540 ? -1 : 1;
        const back = who === 'b' && turned(t) && !base.sit;
        const nod = beats.some((b, i) => b.animation === 'nod' && (b.from ?? 'a') === who && t > at(i).start && t < at(i).start + 0.8) ? 8 * Math.sin(t * 12) : 0;
        const arm: Arm | undefined = A === 'death' && who === 'a' && id === 'door' ? 'board' : B === 'death' && who === 'b' && !base.sit ? 'board' : base.arm;
        void other;
        return {
          ...base, arm, x: base.x + dir * out * 620, face: out > 0.02 && when('leave').some((x) => (x.b.from ?? 'a') === who) ? (dir as 1 | -1) : base.face,
          talk: speaking(who, t), blink: blink(who === 'a' ? 0 : 1, t), mood: moods(who, t), turn: back ? -1 : 1, bob: 2.5 * Math.sin(t * 1.9 + (who === 'a' ? 0 : 2)) + step + nod,
        };
      };
      if (!alone && stage.b) figure(ink, B, pose('b', stage.b, true));
      if (id !== 'door') figure(ink, A, pose('a', stage.a, false));
      stage.front?.(ink, s);
      if (id === 'door' && walk('a', t) < 0.995) figure(ink, A, pose('a', stage.a, false));
      // the tail of the line: from the words to the mouth
      const i = tl.beats.findIndex((b) => b.text && t >= b.start + 0.05 && t < b.until - 0.34);
      const b = i >= 0 && voices[i] ? beats[i]! : null;
      // the author signs where the tail was
      if (b && isShown(-9) && b.animation !== 'note' && !(tl.signature && t > tl.signature.in - 0.1)) {
        const bl = blocks.find((x) => x.beat === i)!;
        const y0 = bl.rect.y + bl.rect.h + 14;
        const who = voices[i] === 'off' ? null : voices[i] === 'b' ? stage.b : stage.a;
        const grow = easeOut(clamp((t - at(i).start) / 0.35), 3);
        const from: P = [clamp((who ? who.x : id === 'door' ? 900 : 1010) * 0.62 + 540 * 0.38, 300, 780), y0];
        const h = who ? (who.sit ? 0.86 : 0.98) * (who.height ?? 620) : 0;
        const to: P = who ? [who.x + who.face * 34, who.y - h + (who.sit ? 40 : 0) - 34] : [id === 'door' ? 938 : 1060, id === 'door' ? 960 : 800];
        if (to[1] - y0 > 26) ink.line([from, [lerp(from[0], to[0], 0.5) + 14, lerp(from[1], to[1], 0.55)], [lerp(from[0], to[0], grow), lerp(from[1], to[1], grow)]], 6.5, { press: 'out' });
      }
    };

    return {
      scene: SCENE,
      ink: 'dark',
      stock: { ...STOCK, exposure: 1.02, bloom: 0.08, threshold: 1.6, halation: 0, vignette: 0.28, grain: 0.05, aberration: 0.3, saturation: 1, weave: 0.35, flicker: 0.003 },
      auxSize: [1080, 1920],
      signatureY: clamp(blocks.at(-1)!.rect.y + blocks.at(-1)!.rect.h + 74, 590, 664),
      signatureInk: 'dark',
      frame: (t) => {
        const f = (w: Parameters<typeof wordIn>[1]) => wordIn(tl, w, t, 0.16) * pageAlpha(tl, w.beat, t, 0.22);
        const step = Math.floor(t * 12);
        const D = tl.duration;
        return {
          textKey: keyOf(blocks, f),
          paintText: (ctx) => paintWords(ctx, blocks, f),
          auxKey: String(step),
          paintAux: (ctx) => paint(ctx, step / 12, Math.floor(step / 2) % 4),
          uniforms: {
            uView: [drift(t, D, 1, 4), drift(t, D, 2, 3), 1 + 0.028 * smoothstep(0, D, t), 0],
            uTone: [0.93, 0.895, 0.82, 1],
          },
        };
      },
    };
  },
};
