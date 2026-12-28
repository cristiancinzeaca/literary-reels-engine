import { clamp, noise1, rng, smoothstep, TAU } from '../../core/math.ts';
import { STOCK } from '../gl/pipeline.ts';
import { applyFace, paintWords } from '../type/layout.ts';
import { keyOf, pages } from './common.ts';
import type { SetModule } from './types.ts';

/*
 * Title cards from a film that nobody restored. Painted lettering on black board, photographed
 * by a hand-cranked camera: the frame weaves, the light pulses, splices jump.
 */
const CARD = { x: 62, y: 214, w: 956, h: 1106 };

const SCENE = /* glsl */ `
uniform vec4 uGate;   // jump y, splice white 0..1, iris radius, crank flicker
uniform vec3 uTint;
uniform float uCardId;
vec3 scene(vec2 px,inout float mask){
  vec2 p=px;p.y+=uGate.x;
  /* the frame line rolls into view on a splice */
  float wrap=step(1920.,p.y)+step(p.y,0.);p.y=mod(p.y,1920.);
  /* barrel of an old lens */
  vec2 c=(p-vec2(540.,960.))/960.;p=vec2(540.,960.)+(p-vec2(540.,960.))*(1.+.012*dot(c,c));
  float board=fbm(p*.006)*.6+vn(p*.4)*.4;
  vec3 col=vec3(.0065)*(.6+.9*board);
  vec4 a=texture(uAux,p/vec2(1080.,1920.));
  vec4 t=texture(uText,p/vec2(1080.,1920.));float cov=t.a*t.g;
  /* gouache: uneven, a little chipped */
  float dry=smoothstep(.10,.42,fbm(p*.035+uCardId*7.)+.25*vn(p*.55)-.12);
  float ink=max(cov*mix(.80,1.,dry),a.r*mix(.62,.95,dry));mask=cov;
  /* emulsion spreads the whites */
  float bleed=soft(p)*.20+wide(p)*.10;
  float hot=1.12-.55*dot(c*vec2(1.25,.85),c*vec2(1.25,.85));
  col+=(vec3(.80)*ink+vec3(.10)*bleed)*hot;
  col*=uGate.w;
  /* iris */
  float r=length((p-vec2(540.,770.))*vec2(1.,.92));col*=smoothstep(uGate.z,uGate.z-60.,r);
  col=mix(col,vec3(1.25),uGate.y);
  /* tinted stock */
  float l=lum(col);col=l*mix(uTint,vec3(1.,.98,.93),smoothstep(.25,1.,l));
  /* the edge of the gate */
  vec2 e=abs(px-vec2(540.,960.))-vec2(540.,960.)+vec2(14.,16.);float g=length(max(e+34.,0.))-34.+3.*vn(px*.07);
  col*=smoothstep(7.,-7.,g);mask*=1.-wrap;
  return col;
}`;

type Ctx = CanvasRenderingContext2D;

/** Hand-ruled border with a slight wobble, never two lines quite parallel. */
const ruled = (ctx: Ctx, x: number, y: number, w: number, h: number, lw: number, seed: number, cut = 0): void => {
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  const side = (x0: number, y0: number, x1: number, y1: number, s: number) => {
    const n = 26;
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const d = noise1(u * 7, seed + s) * 1.5;
      const px = x0 + (x1 - x0) * u + (y1 !== y0 ? d : 0);
      const py = y0 + (y1 - y0) * u + (x1 !== x0 ? d : 0);
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    ctx.stroke();
  };
  side(x + cut, y, x + w - cut, y, 1);
  side(x + w, y + cut, x + w, y + h - cut, 2);
  side(x + w - cut, y + h, x + cut, y + h, 3);
  side(x, y + h - cut, x, y + cut, 4);
};

/** Corner flourish: two scrolls and a leaf, mirrored for each corner. */
const flourish = (ctx: Ctx, x: number, y: number, sx: number, sy: number): void => {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sx, sy);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 104);
  ctx.bezierCurveTo(4, 60, 22, 40, 48, 44);
  ctx.bezierCurveTo(70, 48, 70, 78, 50, 78);
  ctx.bezierCurveTo(36, 78, 36, 60, 49, 61);
  ctx.moveTo(104, 0);
  ctx.bezierCurveTo(60, 4, 40, 22, 44, 48);
  ctx.bezierCurveTo(48, 70, 78, 70, 78, 50);
  ctx.bezierCurveTo(78, 36, 60, 36, 61, 49);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(8, 8);
  ctx.quadraticCurveTo(34, 10, 38, 38);
  ctx.quadraticCurveTo(10, 34, 8, 8);
  ctx.fill();
  ctx.restore();
};

/** A pocket watch whose hands never agree with the story. */
const watch = (ctx: Ctx, x: number, y: number, r: number, turn: number): void => {
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.stroke();
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(x, y, r - 9, 0, TAU);
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x, y - r - 3);
  ctx.lineTo(x, y - r - 13);
  ctx.moveTo(x + 11, y - r - 24);
  ctx.arc(x, y - r - 24, 11, 0, TAU);
  ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const k = i % 3 === 0 ? 14 : 7;
    ctx.lineWidth = i % 3 === 0 ? 4 : 2.6;
    ctx.beginPath();
    ctx.moveTo(x + Math.sin(a) * (r - 14), y - Math.cos(a) * (r - 14));
    ctx.lineTo(x + Math.sin(a) * (r - 14 - k), y - Math.cos(a) * (r - 14 - k));
    ctx.stroke();
  }
  const hand = (a: number, l: number, w: number) => {
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x - Math.sin(a) * 8, y + Math.cos(a) * 8);
    ctx.lineTo(x + Math.sin(a) * l, y - Math.cos(a) * l);
    ctx.stroke();
  };
  hand(turn, r * 0.68, 4);
  hand(turn / 12 + 1.1, r * 0.44, 6);
};

export const intertitle: SetModule = {
  fonts: ['fell', 'ibarra'],
  build: ({ reel, tl, seed }) => {
    const box = { x: CARD.x + 92, y: 474, w: CARD.w - 184, h: 560 };
    const blocks = pages(tl, box, { face: { font: 'fell' }, min: 80 * reel.textScale, max: 132 * reel.textScale, align: 'center', valign: 'middle', leading: 1.06, maxLines: 5 });
    const imprint = String(reel.props.studio ?? '');
    const D = tl.duration;
    const written = tl.beats.filter((b) => b.text);
    const cuts = written.slice(1).map((b) => b.start - 0.1);
    const r = rng(seed + 57);
    // early features were tinted scene by scene: amber for rooms, blue for the night
    const tints = written.map((_, i) => (i === written.length - 1 ? [0.62, 0.78, 1.0] : r() < 0.3 ? [0.74, 0.9, 0.78] : [1.0, 0.8, 0.54]));
    return {
      scene: SCENE,
      stock: { ...STOCK, exposure: 1.25, bloom: 0.5, threshold: 0.55, halation: 0.05, vignette: 0.95, grain: 0.17, aberration: 0.6, saturation: 0.9, weave: 3.4, flicker: 0.055, scratches: 0.85, lift: [0.006, 0.006, 0.006] },
      signatureY: 1164,
      frame: (time) => {
        const t = time < 0 ? 0 : time;
        // hand-cranked: movement happens on eighteens, not thirties
        const crank = Math.floor(t * 18) / 18;
        const past = cuts.filter((c) => t >= c).length;
        const cur = written[past]!;
        const since = past ? t - cuts[past - 1]! : t;
        const jump = past && since < 0.17 ? (1 - since / 0.17) * (past % 2 ? -210 : 170) : 0;
        const white = past && since < 0.036 ? 0.9 : past && since < 0.07 ? 0.25 : 0;
        const prog = (w: { beat: number }) => (w.beat === cur.index ? 1 : 0);
        const signing = tl.signature ? smoothstep(tl.signature.in - 0.1, tl.signature.in + 0.5, t) : 0;
        const ornament = tl.signature ? 1 - smoothstep(tl.signature.in - 0.5, tl.signature.in - 0.05, t) : 1;
        const irisOut = tl.loop ? smoothstep(D - 0.62, D - 0.12, time) : 0;
        const irisIn = smoothstep(-0.12, 0.34, t);
        return {
          textKey: `${past}|${keyOf(blocks, prog)}`,
          paintText: (ctx) => paintWords(ctx, blocks, prog),
          auxKey: `${crank.toFixed(3)}|${signing > 0.5}|${ornament.toFixed(2)}`,
          paintAux: (ctx) => {
            ctx.strokeStyle = 'rgb(255,0,0)';
            ctx.fillStyle = 'rgb(255,0,0)';
            const { x, y, w, h } = CARD;
            ruled(ctx, x, y, w, h, 7, 1, 30);
            ruled(ctx, x + 24, y + 24, w - 48, h - 48, 2.6, 7, 118);
            for (const [cx, cy, sx, sy] of [[x + 16, y + 16, 1, 1], [x + w - 16, y + 16, -1, 1], [x + 16, y + h - 16, 1, -1], [x + w - 16, y + h - 16, -1, -1]] as const) flourish(ctx, cx, cy, sx, sy);
            watch(ctx, 540, y + 148, 62, (crank / D) * TAU * 14);
            // small ornament between text and imprint. It leaves before the author signs in its place
            ctx.globalAlpha = ornament;
            ctx.lineWidth = 3;
            const oy = y + h - 158;
            ctx.beginPath();
            ctx.moveTo(400, oy);
            ctx.quadraticCurveTo(470, oy - 15, 522, oy);
            ctx.moveTo(680, oy);
            ctx.quadraticCurveTo(610, oy - 15, 558, oy);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(540, oy - 13);
            ctx.lineTo(552, oy);
            ctx.lineTo(540, oy + 13);
            ctx.lineTo(528, oy);
            ctx.fill();
            ctx.globalAlpha = 1;
            if (imprint && signing < 0.5) {
              applyFace(ctx, { font: 'fell' }, 36);
              ctx.textAlign = 'center';
              ctx.globalAlpha = 0.72;
              ctx.fillText(imprint, 540, y + h - 74);
              ctx.globalAlpha = 1;
            }
          },
          uniforms: {
            uGate: [jump + 1.8 * noise1(crank * 9, 3), white, 1500 * clamp(irisIn) * (1 - irisOut) + 40 * (1 - irisOut), 0.93 + 0.1 * noise1(crank * 11, 4) + 0.05 * noise1(crank * 3, 8)],
            uTint: tints[past]!,
            uCardId: past,
          },
        };
      },
      auxSize: [1080, 1920],
    };
  },
};
