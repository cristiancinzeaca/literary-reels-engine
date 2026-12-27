import type { CastId } from '../../core/templates-stories.ts';
import type { Ink, P } from './ink.ts';

/** Flat washes. The drawings are black and white with one tired red. */
export const WASH = { skin: '#efe3cf', light: '#ddd4c3', mid: '#b1a797', dark: '#6d655a', black: '#23201d', white: '#f7f1e4', red: '#b2432f', wood: '#c3ab86' } as const;

type Hair = 'tufts' | 'bun' | 'short' | 'long' | 'cap' | 'hood' | 'ring';
type Garment = 'robe' | 'cloak' | 'coat' | 'suit' | 'jumper' | 'dress' | 'shorts';
type Looks = { h: number; stoop: number; hair: Hair; garment: Garment; tone: string; nose: number; glasses?: boolean; moustache?: boolean; hairTone: string };

const LOOKS: Record<CastId, Looks> = {
  'old-man': { h: 0.93, stoop: 26, hair: 'tufts', garment: 'robe', tone: WASH.mid, nose: 1.3, glasses: true, moustache: true, hairTone: WASH.white },
  'old-woman': { h: 0.85, stoop: 24, hair: 'bun', garment: 'dress', tone: WASH.mid, nose: 0.95, glasses: true, hairTone: WASH.white },
  death: { h: 1.13, stoop: 14, hair: 'hood', garment: 'cloak', tone: WASH.black, nose: 0, hairTone: WASH.black },
  doctor: { h: 1, stoop: 4, hair: 'short', garment: 'coat', tone: WASH.white, nose: 0.95, glasses: true, hairTone: WASH.dark },
  clerk: { h: 0.97, stoop: 10, hair: 'ring', garment: 'suit', tone: WASH.dark, nose: 1.12, moustache: true, hairTone: WASH.dark },
  man: { h: 1, stoop: 6, hair: 'short', garment: 'jumper', tone: WASH.mid, nose: 1.05, hairTone: WASH.black },
  woman: { h: 0.97, stoop: 4, hair: 'long', garment: 'dress', tone: WASH.light, nose: 0.75, hairTone: WASH.dark },
  child: { h: 0.62, stoop: 0, hair: 'cap', garment: 'shorts', tone: WASH.red, nose: 0.6, hairTone: WASH.dark },
};

/** An arm or a leg: one form with one outline, however it bends. */
const limb = (ink: Ink, pts: readonly P[], w: number, fill: string, line: number): void => {
  const c = ink.curve(pts, false, 26);
  const n = c.length;
  const side = (s: 1 | -1): P[] => c.map((p, i): P => {
    const a = c[Math.max(0, i - 1)]!, b = c[Math.min(n - 1, i + 1)]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const h = (w / 2) * s * (i === 0 || i === n - 1 ? 0.78 : 1);
    return [p[0] - ((b[1] - a[1]) / l) * h, p[1] + ((b[0] - a[0]) / l) * h];
  });
  ink.shape([...side(1), ...side(-1).reverse()], { fill, line, wobble: 0.9 });
};

export type Arm = 'down' | 'board' | 'door' | 'hip' | 'point' | 'feed' | 'lap' | 'note' | 'shrug';
export type Pose = {
  x: number;
  /** Ground (standing) or seat height (sitting), in page pixels. */
  y: number;
  /** 1 = looks right, -1 = looks left. */
  face: 1 | -1;
  height?: number;
  sit?: boolean;
  arm?: Arm;
  /** Mouth, 0 closed to 1 wide open. */
  talk?: number;
  blink?: number;
  /** -1 bored, 0 neutral, 1 alarmed. */
  mood?: number;
  /** Head turned away from the body: 1 = straight, -1 = looking behind. */
  turn?: 1 | -1;
  bob?: number;
  scythe?: boolean;
};

/** Draws one character and says where the mouth is, so that a line can point at it. */
export const figure = (ink: Ink, id: CastId, p: Pose): { mouth: P; hand: P; head: P } => {
  const L = LOOKS[id];
  const H = (p.height ?? 620) * L.h;
  const u = H / 600;
  const f = p.face;
  const bob = p.bob ?? 0;
  // body space: origin at the feet (or seat), x forward, y up; stoop bends it forward with height
  const lift = p.sit ? 0.40 * H : 0;
  const at = (x: number, y: number): P => {
    const yy = y - lift;
    const k = Math.max(0, y / H);
    return [p.x + f * (x * u + L.stoop * k * k * 1.3), p.y - yy - bob * k];
  };
  const tone = L.tone;
  const cloak = L.garment === 'cloak';
  const lineW = 6.4 * Math.max(0.8, u);

  const hem = p.sit ? 0.40 * H - 8 * u : cloak ? 0.015 * H : L.garment === 'suit' || L.garment === 'jumper' || L.garment === 'shorts' ? 0.38 * H : L.garment === 'coat' ? 0.24 * H : 0.12 * H;
  // ---- legs
  const shoe = (x: number, y: number, c: string) => ink.shape([[x - f * 20 * u, y], [x - f * 18 * u, y - 24 * u], [x + f * 10 * u, y - 28 * u], [x + f * 46 * u, y - 14 * u], [x + f * 50 * u, y], [x + f * 10 * u, y + 2]], { fill: c, line: lineW * 0.85 });
  if (!cloak) {
    const legTone = L.garment === 'shorts' || L.garment === 'dress' ? WASH.skin : L.garment === 'robe' ? WASH.white : WASH.dark;
    if (p.sit) {
      const seat = p.y;
      const foot = seat + 0.40 * H * 0.62 + 40 * u;
      for (const dx of [18, -8]) {
        const knee: P = [p.x + f * (128 + dx) * u, seat - 20 * u];
        limb(ink, [[p.x + f * 10 * u, seat - 26 * u], knee, [knee[0] + f * 4 * u, foot - 18 * u]], 58 * u, legTone, lineW * 0.9);
        shoe(knee[0] + f * 2 * u, foot, L.garment === 'robe' ? WASH.red : WASH.black);
      }
    } else {
      for (const dx of [-34, 26]) {
        const a = at(dx, hem + 0.05 * H), b: P = [p.x + f * dx * u, p.y - 16 * u];
        limb(ink, [a, b], 44 * u, legTone, lineW * 0.9);
        if (L.garment === 'robe') for (const k of [-10, 0, 10]) ink.line([[a[0] + k * u, a[1]], [b[0] + k * u, b[1]]], 1.8, { press: 'even', color: WASH.mid });
        shoe(p.x + f * dx * u, p.y, L.garment === 'robe' || L.garment === 'dress' ? WASH.red : WASH.black);
      }
    }
  }

  // ---- far arm, behind the body
  const arm = p.arm ?? 'down';
  const sleeve = (pts: P[], w = 46) => {
    limb(ink, pts, w * u, cloak ? '#2f2b27' : tone, lineW * 0.9);
  };
  const palm = (c: P, s = 1): void => {
    if (cloak) {
      for (const k of [-1, 0, 1]) ink.line([[c[0], c[1]], [c[0] + f * (20 + 3 * k) * u, c[1] + k * 9 * u]], 7 * u, { color: ink.color, press: 'even' });
      for (const k of [-1, 0, 1]) ink.line([[c[0], c[1]], [c[0] + f * (20 + 3 * k) * u, c[1] + k * 9 * u]], 3.6 * u, { color: WASH.white, press: 'even' });
      ink.oval(c[0], c[1], 11 * u * s, 10 * u * s, { fill: WASH.white, line: 3.4 });
    } else ink.oval(c[0], c[1], 17 * u * s, 15 * u * s, { fill: WASH.skin, line: 4.6 });
  };

  // ---- body
  const wide = cloak ? 1.28 : L.garment === 'dress' ? 1.1 : 1;
  const torso: P[] = [
    at(-26, 0.765 * H), at(-66 * wide, 0.68 * H), at(-80 * wide, 0.5 * H), at(-(p.sit ? 84 : 78 + (0.38 * H - hem) * 0.10) * wide, hem),
    at((p.sit ? 78 : 74 + (0.38 * H - hem) * 0.10) * wide, hem), at(80 * wide, 0.48 * H), at(62 * wide, 0.67 * H), at(30, 0.765 * H),
  ];
  ink.shape(torso, { fill: cloak ? WASH.black : tone, line: lineW, shift: cloak ? [0, 0] : [3, 2] });
  if (cloak) {
    for (const x of [-52, -20, 30, 62]) ink.line([at(x * 0.8, 0.62 * H), at(x, 0.34 * H), at(x * 1.25, hem + 8)], 3.2, { color: '#5a534b' });
  } else if (L.garment === 'robe') {
    ink.line([at(14, 0.76 * H), at(34, 0.6 * H), at(12, 0.44 * H), at(18, hem)], 4.6);
    ink.line([at(-6, 0.76 * H), at(20, 0.62 * H)], 4);
    ink.line([at(-78, 0.45 * H), at(0, 0.43 * H), at(80, 0.45 * H)], 13 * u, { press: 'even' });
    ink.line([at(-78, 0.45 * H), at(0, 0.43 * H), at(80, 0.45 * H)], 6 * u, { press: 'even', color: WASH.light });
    ink.line([at(16, 0.43 * H), at(10, 0.33 * H)], 5);
    ink.line([at(20, 0.43 * H), at(30, 0.32 * H)], 5);
    ink.hatch([at(-74, 0.6 * H), at(-30, 0.62 * H), at(-34, hem + 10), at(-84, hem + 6)], { angle: 1.25, gap: 11, w: 2.2 });
  } else if (L.garment === 'coat' || L.garment === 'suit') {
    ink.shape([at(6, 0.765 * H), at(34, 0.72 * H), at(26, 0.55 * H), at(12, 0.62 * H)], { fill: WASH.white, line: 3.6 });
    ink.shape([at(20, 0.73 * H), at(27, 0.72 * H), at(29, 0.57 * H), at(23, 0.54 * H), at(18, 0.58 * H)], { fill: L.garment === 'suit' ? WASH.red : WASH.dark, line: 3 });
    ink.line([at(26, 0.55 * H), at(22, 0.46 * H), at(20, hem)], 4.4);
    for (const k of [0.5, 0.43]) ink.dot(...at(8, k * H), 4 * u);
    if (L.garment === 'coat') {
      ink.line([at(-10, 0.75 * H), at(-4, 0.62 * H), at(34, 0.6 * H), at(40, 0.72 * H)], 5.6);
      ink.oval(...at(-4, 0.60 * H), 9 * u, 9 * u, { fill: WASH.mid, line: 3.4 });
      ink.shape([at(-50, 0.46 * H), at(-14, 0.46 * H), at(-16, 0.38 * H), at(-48, 0.38 * H)], { line: 3.4, straight: true });
    } else ink.hatch([at(-78, 0.64 * H), at(-34, 0.66 * H), at(-36, hem + 4), at(-82, hem + 4)], { angle: 1.2, gap: 10, w: 2.2 });
  } else if (L.garment === 'dress') {
    ink.line([at(-80, 0.49 * H), at(0, 0.47 * H), at(82, 0.49 * H)], 5);
    ink.line([at(10, 0.76 * H), at(24, 0.62 * H), at(14, 0.48 * H)], 4);
    for (const x of [-46, -8, 34]) ink.line([at(x * 0.7, 0.45 * H), at(x * 1.15, hem + 6)], 3);
    ink.hatch([at(-74, 0.44 * H), at(-40, 0.44 * H), at(-52, hem + 6), at(-92, hem + 6)], { angle: 1.4, gap: 12, w: 2.2 });
  } else {
    ink.line([at(-24, 0.752 * H), at(4, 0.735 * H), at(28, 0.752 * H)], 6);
    ink.line([at(-78, hem + 16), at(0, hem + 12), at(76, hem + 16)], 3.4);
    ink.hatch([at(-76, 0.62 * H), at(-38, 0.64 * H), at(-40, hem + 6), at(-80, hem + 6)], { angle: 1.2, gap: 12, w: 2.2 });
  }

  // ---- head
  const t = f * (p.turn ?? 1);
  const r = 61 * u * (id === 'child' ? 1.42 : 1);
  const c0 = at(12, 0.765 * H);
  const cx = c0[0] + f * 8 * u - (p.turn === -1 ? f * 6 * u : 0);
  const cy = c0[1] - r * 0.92;
  const h = (x: number, y: number): P => [cx + t * x * r, cy + y * r];
  const talk = p.talk ?? 0;
  const mood = p.mood ?? 0;
  if (cloak) {
    ink.shape([h(-1.35, 1.15), h(-1.5, -0.1), h(-1.0, -1.35), h(0.1, -1.72), h(0.95, -1.2), h(1.12, -0.2), h(0.96, 0.9), h(0.4, 1.3), h(-0.5, 1.45)], { fill: WASH.black, line: lineW });
    ink.line([h(-1.1, 0.6), h(-1.2, -0.2), h(-0.8, -1.0)], 3, { color: '#5a534b' });
    // a skull that has heard every excuse
    ink.shape([h(-0.42, -0.5), h(0.05, -1.02), h(0.66, -0.84), h(0.92, -0.2), h(0.80, 0.32), h(0.62, 0.52 + talk * 0.05), h(0.52, 0.86 + talk * 0.16), h(0.12, 0.88 + talk * 0.16), h(-0.05, 0.5), h(-0.4, 0.2)], { fill: WASH.white, line: 5 });
    const lid = Math.max(0.12, 1 - (p.blink ?? 0));
    ink.oval(...h(0.16, -0.14), r * 0.215, r * 0.25 * lid, { fill: WASH.black, line: 3 });
    ink.oval(...h(0.68, -0.16), r * 0.17, r * 0.23 * lid, { fill: WASH.black, line: 3 });
    ink.shape([h(0.44, 0.10), h(0.54, 0.30), h(0.36, 0.30)], { fill: WASH.black, line: 2, straight: true });
    ink.line([h(0.10, 0.54), h(0.40, 0.58), h(0.70, 0.50)], 3.6);
    for (const x of [0.22, 0.36, 0.5]) ink.line([h(x, 0.47), h(x + 0.01, 0.64)], 2.8, { press: 'even' });
    if (talk > 0.1) ink.oval(...h(0.38, 0.68), r * 0.2, r * 0.11 * talk + 2, { fill: WASH.black, line: 2 });
  } else {
    if (L.hair === 'long') ink.shape([h(-1.15, 1.35), h(-1.3, -0.2), h(-0.7, -1.18), h(0.3, -1.25), h(0.7, -0.8), h(-0.2, 0.4), h(-0.35, 1.4)], { fill: L.hairTone, line: lineW * 0.9 });
    if (L.hair === 'bun') ink.oval(...h(-0.92, -0.82), r * 0.42, r * 0.38, { fill: L.hairTone, line: 5 });
    ink.shape([h(-0.94, -0.05), h(-0.72, -0.76), h(0.05, -1.05), h(0.70, -0.78), h(0.90, -0.2), h(0.84, 0.35), h(0.62, 0.92 + talk * 0.08), h(0.08, 1.04 + talk * 0.06), h(-0.55, 0.78)], { fill: WASH.skin, line: lineW });
    const hairLine = (pts: P[]) => ink.shape(pts, { fill: L.hairTone, line: 4.6 });
    if (L.hair === 'tufts') {
      hairLine([h(-0.98, 0.32), h(-1.22, 0.02), h(-1.02, -0.36), h(-0.62, -0.42), h(-0.52, 0.02), h(-0.70, 0.36)]);
      ink.line([h(-0.1, -1.04), h(0.05, -1.24), h(0.28, -1.2)], 2.8);
      ink.line([h(0.02, -1.05), h(0.2, -1.16), h(0.4, -1.08)], 2.4);
    } else if (L.hair === 'ring') hairLine([h(-0.96, 0.42), h(-1.06, -0.2), h(-0.66, -0.34), h(-0.44, 0.0), h(-0.58, 0.44)]);
    else if (L.hair === 'short') hairLine([h(-0.98, 0.25), h(-1.05, -0.45), h(-0.62, -1.08), h(0.1, -1.28), h(0.76, -1.0), h(0.74, -0.66), h(0.1, -0.72), h(-0.42, -0.42), h(-0.58, 0.12)]);
    else if (L.hair === 'bun') hairLine([h(-0.98, 0.1), h(-0.92, -0.62), h(-0.35, -1.12), h(0.42, -1.12), h(0.80, -0.72), h(0.2, -0.76), h(-0.4, -0.42), h(-0.66, 0.05)]);
    else if (L.hair === 'long') hairLine([h(-0.9, 0.3), h(-1.0, -0.4), h(-0.5, -1.12), h(0.36, -1.18), h(0.84, -0.74), h(0.3, -0.7), h(-0.3, -0.3), h(-0.5, 0.3)]);
    else if (L.hair === 'cap') {
      ink.shape([h(-0.98, -0.32), h(-0.8, -0.95), h(0.0, -1.24), h(0.66, -0.95), h(0.80, -0.42), h(0, -0.50)], { fill: WASH.dark, line: 5 });
      ink.shape([h(0.55, -0.52), h(1.45, -0.42), h(1.5, -0.28), h(0.62, -0.34)], { fill: WASH.dark, line: 4.4 });
    }
    // ear, eyes, brows
    if (L.hair !== 'long') ink.oval(...h(-0.38, 0.06), r * 0.15, r * 0.24, { fill: WASH.skin, line: 4.2 });
    const lid = Math.max(0.1, 1 - (p.blink ?? 0));
    const big = mood > 0.4 ? 1.35 : 1;
    for (const x of [0.26, 0.74]) {
      if (L.glasses) ink.oval(...h(x, -0.14), r * 0.235, r * 0.235, { fill: WASH.white, line: 4 });
      else if (mood > 0.4) ink.oval(...h(x, -0.16), r * 0.15, r * 0.18, { fill: WASH.white, line: 3 });
      const e = h(x + 0.05, -0.12);
      ink.ctx.fillStyle = ink.color;
      ink.ctx.beginPath();
      ink.ctx.ellipse(e[0], e[1], 5.4 * u * big, 6.6 * u * big * lid, 0, 0, Math.PI * 2);
      ink.ctx.fill();
      if (mood < -0.2) ink.line([h(x - 0.16, -0.24), h(x + 0.18, -0.22)], 4);
    }
    if (L.glasses) ink.line([h(0.02, -0.16), h(-0.34, -0.1)], 3.4);
    const br = mood > 0.4 ? -0.2 : 0;
    ink.line([h(0.06, -0.52 + br + mood * 0.04), h(0.44, -0.56 + br - mood * 0.06)], 7 * u);
    ink.line([h(0.62, -0.56 + br - mood * 0.06), h(0.92, -0.50 + br + mood * 0.04)], 6 * u);
    // nose: the whole character is there
    const n = L.nose;
    ink.shape([h(0.56, -0.12), h(0.76 + 0.42 * n, 0.0), h(0.84 + 0.56 * n, 0.22), h(0.74 + 0.36 * n, 0.42), h(0.58, 0.36)], { fill: WASH.skin, line: 0 });
    ink.line([h(0.60, -0.14), h(0.76 + 0.42 * n, 0.0), h(0.84 + 0.56 * n, 0.22), h(0.74 + 0.36 * n, 0.42), h(0.60, 0.36)], 5.6);
    if (talk > 0.08) ink.oval(...h(0.56, 0.70), r * 0.17, r * (0.05 + 0.17 * talk), { fill: WASH.black, line: 3 });
    else ink.line([h(0.34, 0.68 + mood * 0.03), h(0.58, 0.67), h(0.80, 0.63 + mood * 0.05)], 4.6);
    if (L.moustache) ink.shape([h(0.30, 0.52), h(0.62, 0.36), h(1.02, 0.42), h(1.06, 0.56), h(0.70, 0.58), h(0.36, 0.66)], { fill: L.hairTone, line: 4 });
    if (id === 'old-man' || id === 'old-woman') {
      ink.line([h(0.18, 0.28), h(0.28, 0.44)], 2.6);
      ink.line([h(0.06, 0.34), h(0.14, 0.52)], 2.4);
    }
  }

  // ---- near arm
  const S = at(-10, 0.69 * H);
  const go = (ex: number, ey: number, hx: number, hy: number): [P, P] => [at(ex, ey * H), at(hx, hy * H)];
  const [E, W]: [P, P] = {
    down: go(-34, 0.53, -22, 0.39), board: go(-6, 0.52, 64, 0.56), door: go(40, 0.56, 104, 0.6), hip: go(-86, 0.56, -34, 0.45), point: go(40, 0.62, 132, 0.70),
    feed: go(24, 0.52, 104, 0.5), lap: go(-14, 0.5, 60, 0.45), note: go(60, 0.66, 150, 0.72), shrug: go(-30, 0.54, 48, 0.62),
  }[arm] as [P, P];
  if (arm === 'board' && cloak) {
    // the list of the day
    const b = at(96, 0.60 * H);
    ink.shape([[b[0] - f * 44 * u, b[1] + 64 * u], [b[0] - f * 26 * u, b[1] - 66 * u], [b[0] + f * 40 * u, b[1] - 58 * u], [b[0] + f * 22 * u, b[1] + 72 * u]], { fill: WASH.wood, line: 5, straight: true });
    ink.shape([[b[0] - f * 32 * u, b[1] + 54 * u], [b[0] - f * 17 * u, b[1] - 48 * u], [b[0] + f * 30 * u, b[1] - 42 * u], [b[0] + f * 14 * u, b[1] + 60 * u]], { fill: WASH.white, line: 3, straight: true });
    for (let i = 0; i < 5; i++) ink.line([[b[0] - f * (19 - i * -1.6) * u, b[1] + (-26 + i * 17) * u], [b[0] + f * (18 - i * 2.2) * u, b[1] + (-22 + i * 17) * u]], 2.8, { press: 'even', color: i === 1 ? WASH.red : ink.color });
  }
  if (cloak && p.scythe !== false) {
    const g = at(-88, 0.5 * H);
    const top: P = [g[0] - f * 14 * u, g[1] - 0.72 * H];
    ink.line([[g[0] + f * 10 * u, g[1] + 0.48 * H], g, top], 12 * u, { press: 'even', color: ink.color });
    ink.line([[g[0] + f * 10 * u, g[1] + 0.48 * H], g, top], 5.6 * u, { press: 'even', color: WASH.wood });
    ink.shape([[top[0] - f * 10 * u, top[1] + 6 * u], [top[0] + f * 70 * u, top[1] - 34 * u], [top[0] + f * 176 * u, top[1] + 8 * u], [top[0] + f * 214 * u, top[1] + 74 * u], [top[0] + f * 150 * u, top[1] + 34 * u], [top[0] + f * 60 * u, top[1] + 16 * u]], { fill: WASH.light, line: 5 });
    palm([g[0], g[1] - 40 * u]);
  }
  sleeve([S, E, W], cloak ? 58 : 46);
  palm([W[0] + (W[0] - E[0]) * 0.12, W[1] + (W[1] - E[1]) * 0.12]);
  return { mouth: h(0.9, 0.6), hand: W, head: [cx, cy] };
};
