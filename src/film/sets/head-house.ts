import { clamp, drift, easeInOut, lerp, noise1, smoothstep } from '../../core/math.ts';
import { CAST, ROOMS, type CastId } from '../../core/templates-stories.ts';
import { STOCK } from '../gl/pipeline.ts';
import { paintWords, shift } from '../type/layout.ts';
import { figure, WASH } from './cast.ts';
import { keyOf, pageAlpha, pages, wordIn } from './common.ts';
import { Ink, INK_SCENE, type P } from './ink.ts';
import type { SetModule } from './types.ts';

/*
 * An anatomical plate drawn by an architect. The first shot shows the whole head; then somebody goes
 * up the stairs, and we go with him, to find out who is making that noise.
 */
const SCENE = INK_SCENE + /* glsl */ `
vec3 scene(vec2 px,inout float mask){
  vec3 col=inkPage(px,mask);return col;}`;

const W = 1000;
const HH = 1300;
/** Profile of the head, in fractions of W x HH. */
const HEAD: P[] = [[0.31, 1.03], [0.285, 0.9], [0.16, 0.79], [0.045, 0.6], [0.02, 0.38], [0.12, 0.13], [0.42, 0.005], [0.72, 0.075], [0.855, 0.27], [0.852, 0.375], [0.93, 0.47], [0.992, 0.545], [0.905, 0.585], [0.925, 0.625], [0.893, 0.65], [0.918, 0.69], [0.872, 0.725], [0.888, 0.8], [0.76, 0.865], [0.645, 0.905], [0.65, 1.03]];
/** Floor lines (fraction of HH) and the usable width of each storey. */
const FLOORS = [
  { y0: 0.875, y1: 1.0, x0: 0.33, x1: 0.62 },
  { y0: 0.705, y1: 0.875, x0: 0.24, x1: 0.83 },
  { y0: 0.525, y1: 0.705, x0: 0.09, x1: 0.86 },
  { y0: 0.335, y1: 0.525, x0: 0.06, x1: 0.83 },
  { y0: 0.13, y1: 0.335, x0: 0.13, x1: 0.8 },
] as const;
type RoomId = (typeof ROOMS)[number];
const TOP = 678;

export const headHouse: SetModule = {
  fonts: ['ibarra'],
  build: ({ reel, tl, seed }) => {
    const k = reel.textScale;
    const box = { x: 78, y: 284, w: 924, h: 350 };
    const blocks = pages(tl, box, { face: { font: 'ibarra', weight: 700 }, min: 84 * k, max: 132 * k, align: 'center', valign: 'middle', leading: 1.0, maxLines: 3, scale: { close: 0.92 } });
    // the author signs under the last line when there is room; otherwise on a slip of paper, lower down
    const closing = blocks.find((b) => b.beat === tl.beats.length - 1);
    const roomy = !!closing && closing.rect.h < 252;
    if (closing && roomy) shift(closing, 0, 284 + (350 - closing.rect.h - 118) / 2 - closing.rect.y);
    const fallback: RoomId[] = ['entrance', 'boiler', 'furniture', 'archive', 'door'];
    const given = Array.isArray(reel.props.rooms) ? (reel.props.rooms as string[]) : [];
    const rooms = fallback.map((d, i) => ((ROOMS as readonly string[]).includes(given[i] ?? '') ? (given[i] as RoomId) : d));
    const who = (CAST as readonly string[]).includes(String(reel.props.who)) ? (reel.props.who as CastId) : null;
    const n = tl.beats.length;
    /** Floor shown in scene i: the last scene is always the attic. */
    const floorOf = (i: number) => (i === 0 ? 0 : i === n - 1 ? 4 : Math.min(4, Math.max(1, Math.round((i * 4) / (n - 1)))));

    /** Camera: centre in world units and zoom. */
    const shotOf = (i: number): [number, number, number] => {
      if (i === 0) return [W * 0.5, 452, 0.70];
      const f = FLOORS[floorOf(i)]!;
      return [W * ((f.x0 + f.x1) / 2 + 0.01), HH * ((f.y0 + f.y1) / 2 - 0.012), 1.62];
    };
    const cam = (t: number): [number, number, number] => {
      let c = shotOf(0);
      for (let i = 1; i < n; i++) {
        const a = tl.beats[i]!.start - (i === 1 ? 0.95 : 1.0);
        const u = easeInOut(clamp((t - a) / (i === 1 ? 1.15 : 1.0)));
        if (u <= 0) break;
        const z = shotOf(i);
        c = [lerp(c[0], z[0], u), lerp(c[1], z[1], u), Math.exp(lerp(Math.log(c[2]), Math.log(z[2]), u))];
      }
      const D = tl.duration;
      const push = 1 + 0.03 * smoothstep(0, D, t);
      return [c[0] + drift(t, D, 1, 5), c[1] + drift(t, D, 2, 4), c[2] * push];
    };
    /** Height of the climber, in floors. */
    const climber = (t: number): number => {
      let f = 0;
      for (let i = 1; i < n; i++) {
        const a = tl.beats[i]!.start - 1.05;
        f = lerp(f, floorOf(i), clamp((t - a) / 1.0));
      }
      return f;
    };
    const lit = (floor: number, t: number): number => {
      let v = floor === 4 ? 1 : 0.35;
      for (let i = 1; i < n; i++) if (floorOf(i) === floor) v = Math.max(v, smoothstep(tl.beats[i]!.start - 0.7, tl.beats[i]!.start - 0.1, t));
      return v;
    };

    const drawRoom = (ink: Ink, id: RoomId, x: number, y: number, w: number, h: number, t: number, since: number) => {
      const g = y + h; // floor
      switch (id) {
        case 'entrance':
          ink.shape([[x + w * 0.36, g], [x + w * 0.36, y + 26], [x + w * 0.72, y + 26], [x + w * 0.72, g]], { fill: WASH.wood, line: 4.4, straight: true });
          ink.oval(x + w * 0.66, g - 50, 4, 4, { fill: WASH.white, line: 2 });
          for (let i = 0; i < 4; i++) ink.shape([[x + 10, y + 40 + i * 24], [x + 58, y + 40 + i * 24], [x + 58, y + 58 + i * 24], [x + 10, y + 58 + i * 24]], { fill: i === 3 ? WASH.red : WASH.white, line: 2.6, straight: true });
          break;
        case 'boiler': {
          ink.shape([[x + w * 0.5, g], [x + w * 0.48, y + 70], [x + w * 0.58, y + 46], [x + w * 0.70, y + 46], [x + w * 0.78, y + 70], [x + w * 0.76, g]], { fill: WASH.dark, line: 5 });
          const fire = 0.6 + 0.4 * noise1(t * 6, 3);
          ink.oval(x + w * 0.63, g - 54, 28, 24, { fill: WASH.red, line: 4 });
          ink.oval(x + w * 0.63, g - 50, 14 * fire + 5, 13 * fire + 4, { fill: '#e6a24a', line: 0 });
          ink.line([[x + w * 0.63, y + 46], [x + w * 0.63, y + 16], [x + w * 0.95, y + 16]], 11, { press: 'even', straight: true });
          ink.line([[x + w * 0.52, y + 80], [x + w * 0.36, y + 80], [x + w * 0.36, g]], 8, { press: 'even', straight: true });
          ink.oval(x + w * 0.44, y + 80, 17, 17, { fill: WASH.white, line: 3.4 });
          ink.line([[x + w * 0.44, y + 80], [x + w * 0.44 + 12 * Math.cos(t * 9), y + 80 - 12 * Math.abs(Math.sin(t * 9))]], 3);
          for (let i = 0; i < 3; i++) {
            const u = (t * 0.7 + i / 3) % 1;
            ink.oval(x + w * 0.80 + u * 40, y + 60 - u * 38, 6 + u * 13, 5 + u * 11, { line: 2.4 });
          }
          break;
        }
        case 'washing-machine': {
          const s = 3.5 * Math.sin(t * 47), z = 2.5 * Math.cos(t * 53);
          const X = x + w * 0.62 + s, Y = g - 74 + z;
          ink.shape([[X - 74, g + z], [X - 74, Y - 78], [X + 74, Y - 78], [X + 74, g + z]], { fill: WASH.white, line: 5, straight: true });
          ink.line([[X - 72, Y - 50], [X + 72, Y - 50]], 3, { press: 'even' });
          ink.oval(X + 50, Y - 64, 8, 8, { fill: WASH.red, line: 2.6 });
          ink.oval(X, Y + 10, 48, 48, { fill: WASH.mid, line: 5 });
          for (let i = 0; i < 3; i++) {
            const a = t * 7 + i * 2.1;
            ink.oval(X + 22 * Math.cos(a), Y + 10 + 22 * Math.sin(a), 14, 9, { fill: [WASH.red, WASH.white, WASH.dark][i]!, line: 2.6, tilt: a });
          }
          ink.shape([[x + w * 0.28, g], [x + w * 0.26, g - 44], [x + w * 0.42, g - 44], [x + w * 0.40, g]], { fill: WASH.wood, line: 4 });
          ink.shape([[x + w * 0.27, g - 44], [x + w * 0.31, g - 66], [x + w * 0.37, g - 58], [x + w * 0.41, g - 44]], { fill: WASH.white, line: 3 });
          break;
        }
        case 'furniture': {
          // somebody moves the wardrobe, at the hour when wardrobes are moved
          const push = 46 * smoothstep(0.05, 0.75, since) + 34 * smoothstep(0.85, 1.6, since);
          const X = x + w * 0.62 + push;
          const tilt = 0.03 * Math.sin(t * 16) * (since > 0 && since < 1.7 ? 1 : 0);
          const q = (a: number, b: number): P => [X + a + b * -tilt, g + b];
          ink.shape([q(-52, 0), q(-52, -168), q(56, -168), q(56, 0)], { fill: WASH.wood, line: 5, straight: true });
          ink.line([q(2, -164), q(2, -4)], 3.4);
          ink.shape([q(-60, -168), q(-54, -182), q(60, -182), q(64, -168)], { fill: WASH.wood, line: 4.4, straight: true });
          for (const a of [-6, 12]) ink.dot(...q(a, -84), 4);
          figure(ink, 'man', { x: X - 96, y: g, face: 1, height: 176, arm: 'door', bob: Math.abs(Math.sin(t * 6)) * 3, mood: -0.4 });
          break;
        }
        case 'archive': {
          for (const [i, X] of [x + w * 0.40, x + w * 0.58, x + w * 0.76].entries()) {
            const open = i === 1 ? 26 * smoothstep(0.3, 0.6, since) : 0;
            ink.shape([[X, g], [X, y + 26], [X + 92, y + 26], [X + 92, g]], { fill: WASH.mid, line: 4.6, straight: true });
            for (let d = 0; d < 4; d++) {
              const Y = y + 34 + d * ((h - 38) / 4), dh = (h - 38) / 4 - 8, o = d === 1 ? open : 0;
              ink.shape([[X + 7 - o, Y + o * 0.3], [X + 85 - o, Y + o * 0.3], [X + 85 - o, Y + dh + o * 0.3], [X + 7 - o, Y + dh + o * 0.3]], { fill: o ? WASH.white : WASH.light, line: 3, straight: true });
              ink.line([[X + 34 - o, Y + dh * 0.5 + o * 0.3], [X + 58 - o, Y + dh * 0.5 + o * 0.3]], 4.4, { press: 'even' });
            }
          }
          // the tape recorder never stops
          const X = x + w * 0.24, Y = g - 66;
          ink.shape([[X - 50, g], [X - 50, Y - 2], [X + 50, Y - 2], [X + 50, g]], { fill: WASH.wood, line: 4, straight: true });
          ink.shape([[X - 46, Y], [X - 40, Y - 56], [X + 42, Y - 56], [X + 46, Y]], { fill: WASH.dark, line: 4, straight: true });
          for (const s of [-20, 20]) {
            ink.oval(X + s, Y - 32, 16, 16, { fill: WASH.white, line: 3 });
            for (let i = 0; i < 3; i++) ink.line([[X + s, Y - 32], [X + s + 14 * Math.cos(t * 3 + i * 2.1), Y - 32 + 14 * Math.sin(t * 3 + i * 2.1)]], 2.4, { press: 'even' });
          }
          break;
        }
        case 'bath': {
          const lvl = 5 * Math.sin(t * 2.4);
          ink.shape([[x + w * 0.34, g - 84], [x + w * 0.38, g - 14], [x + w * 0.78, g - 14], [x + w * 0.84, g - 92]], { fill: WASH.white, line: 5.4 });
          ink.line([[x + w * 0.35, g - 72 + lvl * 0.3], [x + w * 0.6, g - 76 - lvl * 0.3], [x + w * 0.82, g - 74]], 3.4);
          for (let i = 0; i < 5; i++) {
            const u = (t * 0.9 + i / 5) % 1;
            ink.oval(x + w * 0.86, g - 84 + u * 84, 4, 7, { fill: WASH.light, line: 2.2 });
          }
          ink.shape([[x + w * 0.70, g + 2], [x + w * 0.80, g - 9], [x + w * 0.96, g - 8], [x + w, g + 2]], { fill: WASH.light, line: 3 });
          break;
        }
        case 'party':
          (['woman', 'clerk', 'old-woman', 'child'] as const).forEach((c, i) => figure(ink, c, { x: x + w * (0.32 + i * 0.17), y: g, face: i % 2 ? -1 : 1, height: 166, arm: i % 2 ? 'feed' : 'shrug', bob: Math.abs(Math.sin(t * 7 + i)) * 7, talk: clamp(Math.sin(t * 13 + i * 2)), mood: 0.2 }));
          for (let i = 0; i < 7; i++) ink.shape([[x + w * (0.2 + i * 0.1), y + 12], [x + w * (0.27 + i * 0.1), y + 12], [x + w * (0.235 + i * 0.1), y + 34]], { fill: i % 2 ? WASH.red : WASH.white, line: 2.4, straight: true });
          break;
        case 'empty': {
          const a = 0.16 * Math.sin(t * 1.7);
          const bx = x + w * 0.55 + Math.sin(a) * 78, by = y + 4 + Math.cos(a) * 78;
          ink.line([[x + w * 0.55, y], [bx, by]], 2.8, { press: 'even' });
          ink.oval(bx, by + 10, 9, 12, { fill: '#e9c56a', line: 3 });
          break;
        }
        case 'door': {
          const o = easeInOut(clamp((since - 0.05) / 0.55));
          const X = x + w * 0.52, wd = 108, top = y + 20;
          ink.shape([[X - 9, g], [X - 9, top - 9], [X + wd + 9, top - 9], [X + wd + 9, g]], { fill: WASH.wood, line: 4.4, straight: true });
          ink.shape([[X, g], [X, top], [X + wd, top], [X + wd, g]], { fill: o > 0.02 ? '#f3dfa6' : WASH.dark, line: 3.4, straight: true });
          if (o > 0.02) {
            // light on the landing
            ink.shape([[X, g], [X + wd, g], [X + wd - 40, g + 12], [X - 150 * o, g + 12]], { fill: '#f3dfa6', line: 0, straight: true });
            if (who) figure(ink, who, { x: X + wd * 0.55, y: g, face: -1, height: who === 'child' ? 210 : 196, arm: 'hip', mood: -0.5, blink: noise1(t * 0.8, 9) > 0.72 ? 1 : 0 });
          }
          // the leaf swings out on its right-hand hinges and leaves the doorway clear
          const e = lerp(X, X + wd * 1.52, o), k = 20 * Math.sin(Math.PI * Math.min(0.72, o)) + 4 * o;
          ink.shape([[X + wd, g], [X + wd, top], [e, top - k], [e, g + k * 0.8]], { fill: WASH.mid, line: 4.4, straight: true });
          if (o < 0.1) ink.dot(X + 14, g - 76, 4.4);
          break;
        }
      }
    };

    const paint = (ctx: CanvasRenderingContext2D, t: number, boil: number) => {
      const [cx, cy, z] = cam(t);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, TOP, 1080, 1920 - TOP);
      ctx.clip();
      const mid = (TOP + 1290) / 2 + 30;
      ctx.translate(540, mid);
      ctx.scale(z, z);
      ctx.translate(-cx, -cy);
      const ink = new Ink(ctx, seed % 991, boil);
      const pts = HEAD.map(([x, y]): P => [x * W, y * HH]);
      // skull: thick wall, drawn as architects draw what they cut through
      ink.shape(pts, { fill: WASH.white, line: 0 });
      ctx.save();
      const outline = ink.curve(pts, true, 12);
      ctx.beginPath();
      outline.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.closePath();
      ctx.clip();
      ctx.fillStyle = WASH.mid;
      ctx.fillRect(-20, -20, W + 40, HH + 80);
      for (let d = -HH; d < W; d += 15) ink.line([[d, HH + 40], [d + HH + 40, 0]], 2, { press: 'even', wobble: 0.5 });
      FLOORS.forEach((f, i) => {
        const [x0, x1, y0, y1] = [f.x0 * W, f.x1 * W, f.y0 * HH, f.y1 * HH];
        const top = y0 + (i === 4 ? 0 : 16);
        const on = lit(i, t);
        ink.shape([[x0, y1], [x0, top], [x1, top], [x1, y1]], { fill: on > 0.6 ? WASH.white : WASH.light, line: 4.6, straight: true });
        if (on < 0.9) {
          ctx.globalAlpha = (1 - on) * 0.34;
          ctx.fillStyle = WASH.black;
          ctx.fillRect(x0, top, x1 - x0, y1 - top);
          ctx.globalAlpha = 1;
        }
        const beat = tl.beats.findIndex((_, j) => j > 0 && floorOf(j) === i);
        const since = beat > 0 ? t - tl.beats[beat]!.start : -1;
        const left = i === 0 ? x0 : x0 + 128; // room for the stairs
        drawRoom(ink, rooms[i]!, left, top, x1 - left, y1 - top, t, since);
        if (i > 0) ink.line([[left, top], [left, top + 20]], 3, { press: 'even' });
        // stairs to the next floor
        if (i > 0 && i < 4) {
          const st = 9, sw = 118 / st, sh = (y1 - top + 14) / st;
          const s: P[] = [];
          for (let q = 0; q < st; q++) s.push([x0 + 6 + q * sw, y1 - q * sh], [x0 + 6 + q * sw, y1 - (q + 1) * sh]);
          ink.line(s, 3.6, { straight: true, press: 'even', wobble: 0.8 });
          ink.line([[x0 + 2, y1 - 52], [x0 + 118, top - 34]], 3.6, { press: 'even' });
        }
      });
      // the eye is a round window
      const ex = 0.775 * W, ey = 0.415 * HH;
      ink.oval(ex, ey, 40, 40, { fill: '#e9c56a', line: 6 });
      ink.line([[ex - 38, ey], [ex + 38, ey]], 3.4, { press: 'even' });
      ink.line([[ex, ey - 38], [ex, ey + 38]], 3.4, { press: 'even' });
      // somebody going up to complain
      const c = climber(t);
      const fi = Math.min(4, Math.floor(c));
      const fr = c - fi;
      const a = FLOORS[fi]!, b = FLOORS[Math.min(4, fi + 1)]!;
      const base = (f: (typeof FLOORS)[number], i: number) => [f.x0 * W + (i === 0 ? 70 : i === 4 ? 230 : 156), f.y1 * HH] as const;
      const [ax, ay] = base(a, fi), [bx, by] = base(b, Math.min(4, fi + 1));
      const mx = lerp(ax, bx, fr), my = lerp(ay, by, fr);
      figure(ink, 'man', { x: mx, y: my, face: fi === 4 || fr > 0 ? 1 : 1, height: 158, arm: fi === 4 ? 'point' : 'down', bob: fr > 0 ? Math.abs(Math.sin(t * 13)) * 9 : 2 * Math.sin(t * 2), blink: noise1(t * 0.9, 4) > 0.75 ? 1 : 0 });
      ctx.restore();
      ink.line(pts, 11, { closed: true, wobble: 1.8 });
      // ear and lips keep it a head
      ink.line([[0.40 * W, 0.50 * HH], [0.335 * W, 0.44 * HH], [0.34 * W, 0.56 * HH]], 0.01);
      ctx.restore();
      // the plate is framed; the caption lives above
      const page = new Ink(ctx, 5, boil);
      page.line([[48, TOP], [540, TOP + 1], [1032, TOP]], 5, { press: 'both' });
    };

    return {
      scene: SCENE,
      ink: 'dark',
      stock: { ...STOCK, exposure: 1.02, bloom: 0.08, threshold: 1.6, halation: 0, vignette: 0.28, grain: 0.05, aberration: 0.3, saturation: 1, weave: 0.35, flicker: 0.003 },
      auxSize: [1080, 1920],
      signatureY: roomy ? closing!.rect.y + closing!.rect.h + 72 : 1196,
      signatureInk: 'dark',
      signaturePaper: !roomy,
      frame: (t) => {
        const f = (w: Parameters<typeof wordIn>[1]) => wordIn(tl, w, t, 0.3) * pageAlpha(tl, w.beat, t);
        return {
          textKey: keyOf(blocks, f),
          paintText: (ctx) => paintWords(ctx, blocks, f),
          auxKey: t.toFixed(3),
          paintAux: (ctx) => paint(ctx, t, Math.floor(t * 7) % 4),
          uniforms: { uView: [0, 0, 1, 0], uTone: [0.93, 0.895, 0.82, 1] },
        };
      },
    };
  },
};
