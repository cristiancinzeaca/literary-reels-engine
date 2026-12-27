import { clamp, drift, easeInOut, lerp, rng, smoothstep } from '../../core/math.ts';
import type { CameraMove, TransitionId } from '../../core/schema.ts';
import { beatsOfReel } from '../../core/timeline.ts';
import type { PictureSource, Uniforms } from '../gl/pipeline.ts';
import type { PlacedBlock } from '../type/layout.ts';
import type { SetContext } from './types.ts';

/*
 * The darkroom shared by every set that shows pictures. A picture is a photograph plus a map of
 * distances; from those two the camera can move inside it, change what is in focus and cross into the next.
 */
export const PHOTO_GLSL = /* glsl */ `
uniform sampler2D uPicA;uniform sampler2D uDepA;uniform sampler2D uPicB;uniform sampler2D uDepB;
uniform vec4 uRect;              // centre and size of the picture on the page, design px
uniform vec4 uCamA;uniform vec4 uCamB;   // centre (uv), zoom, roll
uniform vec4 uPerA;uniform vec4 uPerB;   // uv per px, base mip level, has depth
uniform vec4 uParA;uniform vec4 uParB;   // lateral shift, dolly, plane that does not move
uniform vec4 uFocA;uniform vec4 uFocB;   // focal plane, blur px per unit, tolerance, blur everywhere
uniform vec4 uCross;             // mix, kind (0 cut,1 dissolve,2 dip,3 light,4 focus), text ink, scrim
/* the picture was developed for a screen; undo our own tone curve so that it comes out of it untouched */
vec3 unfilm(vec3 v){vec3 a=pow(clamp(v,0.,.982),vec3(2.2));vec3 A=2.51-2.43*a,B=.03-.59*a,C=.14*a;return (-B+sqrt(max(B*B+4.*A*C,0.)))/(2.*A)/.82;}
/* which point of the picture is behind this pixel, once the camera has moved; z = distance */
vec3 behind(sampler2D dep,vec2 px,vec4 cam,vec4 per,vec4 par){
  vec2 d=rot(cam.w)*(px-uRect.xy);vec2 uv=cam.xy+d*per.xy/cam.z;vec2 q=uv;float z=0.;
  for(int i=0;i<4;i++){z=textureLod(dep,q,1.).r;q=uv-(z-par.w)*(par.xy+(uv-cam.xy)*par.z);}return vec3(q,z);}
vec4 shot(sampler2D pic,sampler2D dep,vec2 px,vec4 cam,vec4 per,vec4 par,vec4 foc){
  vec3 b=behind(dep,px,cam,per,par);vec2 q=b.xy;float z=b.z;
  float coc=max(abs(z-foc.x)*foc.y-foc.z,0.)+foc.w;vec3 c;
  if(coc<.7)c=textureLod(pic,q,per.z).rgb;
  else{
    float l=per.z+log2(1.+coc*.42);vec2 r=coc*.62*per.xy/cam.z;float a=hash3(px).x*.9;c=textureLod(pic,q,l).rgb*1.4;
    for(int i=0;i<6;i++){float t=a+float(i)*1.0472;c+=textureLod(pic,q+r*vec2(cos(t),sin(t)),l).rgb;}
    c/=7.4;}
  return vec4(c,z);}
/* the frame between two shots, still in display values; w = distance */
vec4 frameAt(vec2 px){
  float k=uCross.x;int kind=int(uCross.y+.5);
  if(k<=0.)return shot(uPicA,uDepA,px,uCamA,uPerA,uParA,uFocA);
  if(k>=1.)return shot(uPicB,uDepB,px,uCamB,uPerB,uParB,uFocB);
  if(kind==2){vec4 a=k<.5?shot(uPicA,uDepA,px,uCamA,uPerA,uParA,uFocA):shot(uPicB,uDepB,px,uCamB,uPerB,uParB,uFocB);float f=abs(k*2.-1.);a.rgb*=f*f*(3.-2.*f);return a;}
  vec4 a=shot(uPicA,uDepA,px,uCamA,uPerA,uParA,uFocA),b=shot(uPicB,uDepB,px,uCamB,uPerB,uParB,uFocB);
  if(kind==3){float w=smoothstep(0.,.5,k)*smoothstep(1.,.5,k);float s=smoothstep(.42,.58,k);vec3 c=mix(a.rgb,b.rgb,s);
    float leak=smoothstep(.1,.9,vn(px*.0013+vec2(k*3.,0.))+w*1.1-.35);c=1.-(1.-c)*(1.-vec3(1.,.74,.42)*w*leak);return vec4(c,b.w);}
  float s=kind==4?smoothstep(.35,.65,k):k*k*(3.-2.*k);return mix(a,b,s);}
/* words that come into focus instead of fading in */
float wordsFocus(vec2 px,out float p){
  vec2 uv=px/vec2(1080.,1920.);vec4 w=textureLod(uText,uv,4.2);p=clamp(w.g/max(w.a,.012),0.,1.);
  float l=(1.-smoothstep(.0,.95,p))*4.2;vec4 t=textureLod(uText,uv,l);return t.a*smoothstep(0.,.55,p);}
/* light ink on dark pictures, dark ink on bright ones, and a soft scrim that follows the shape of the words */
vec3 printWords(vec3 col,vec2 px,float cov){
  float s=sat(wide(px)*2.1);float ink=uCross.z;
  vec3 dark=col*(1.-s*uCross.w);vec3 pale=mix(col,vec3(1.45,1.38,1.24),s*uCross.w*.62);
  col=mix(dark,pale,ink);
  return mix(col,mix(vec3(1.30,1.235,1.11),vec3(.017,.014,.013),ink),cov);}
`;

export type Rect = { x: number; y: number; w: number; h: number };
export const FULL: Rect = { x: 540, y: 960, w: 1080, h: 1920 };
type View = readonly [number, number, number];

const PRESETS: Record<string, (k: number) => [View, View]> = {
  still: () => [[0.5, 0.5, 1.04], [0.5, 0.5, 1.04]],
  drift: () => [[0.49, 0.5, 1.06], [0.51, 0.495, 1.09]],
  'push-in': () => [[0.5, 0.5, 1.03], [0.5, 0.49, 1.17]],
  'pull-out': () => [[0.5, 0.49, 1.19], [0.5, 0.5, 1.03]],
  'pan-left': () => [[0.57, 0.5, 1.15], [0.43, 0.5, 1.15]],
  'pan-right': () => [[0.43, 0.5, 1.15], [0.57, 0.5, 1.15]],
  'tilt-up': () => [[0.5, 0.58, 1.18], [0.5, 0.42, 1.18]],
  'tilt-down': () => [[0.5, 0.42, 1.18], [0.5, 0.58, 1.18]],
};

type Move = { t0: number; t1: number; from: View; to: View; f0: number; f1: number };
type Shot = { ref: string; pic: PictureSource; t0: number; t1: number; kind: TransitionId; moves: Move[] };

const KIND: Record<TransitionId, number> = { cut: 0, dissolve: 1, dip: 2, light: 3, focus: 4 };
const LENGTH: Record<TransitionId, number> = { cut: 0, dissolve: 0.9, dip: 1.15, light: 0.8, focus: 0.95 };

export type PhotoState = { pictures: { a?: string; b?: string }; uniforms: Uniforms; shot: number };

/** Groups scenes into shots and answers, for any instant, where the camera is and what is in focus. */
export const planShots = (
  { reel, tl, seed, pictures }: SetContext,
  o: { rect: Rect; transition: TransitionId; depth: number; blur: number; sway: number; zoom?: number },
) => {
  const beats = beatsOfReel(reel);
  const shots: Shot[] = [];
  let ref: string | undefined = beats.find((b) => b.image)?.image;
  const parse = (c: CameraMove | undefined, last: View | null): [View, View] => {
    if (!c) return last ? [last, [last[0], last[1], last[2] * 1.03]] : PRESETS.drift!(0);
    if (typeof c === 'string') {
      const [a, b] = PRESETS[c]!(0);
      return [last ?? a, b];
    }
    return [last && c.to ? last : (c.from as View), (c.to ?? c.from) as View];
  };
  beats.forEach((b, i) => {
    const at = tl.beats[i]!;
    const kind = b.transition ?? o.transition;
    // a new picture, or the same one after an explicit cut, starts a shot
    if (i === 0 || (b.image && b.image !== ref) || (b.image && b.transition)) {
      ref = b.image ?? ref;
      const pic = pictures.get(ref!);
      if (!pic) throw new Error(`the picture "${ref}" is missing`);
      const lead = i === 0 ? 0 : LENGTH[kind] * 0.62 + (kind === 'cut' ? 0.12 : 0);
      const t0 = i === 0 ? 0 : at.start - lead;
      if (shots.length) shots[shots.length - 1]!.t1 = t0 + LENGTH[kind];
      const [from, to] = typeof b.camera === 'object' ? [b.camera.from as View, (b.camera.to ?? b.camera.from) as View] : parse(b.camera ?? 'drift', null);
      const f = b.focus ?? 0.5;
      shots.push({ ref: ref!, pic, t0, t1: tl.duration, kind, moves: [{ t0, t1: tl.duration, from, to, f0: f, f1: f }] });
    } else if (b.camera || b.focus !== undefined) {
      const s = shots[shots.length - 1]!;
      const m = s.moves[s.moves.length - 1]!;
      m.t1 = Math.max(m.t0 + 0.6, at.start - 0.35);
      const now = m.to;
      const [from, to] = parse(b.camera, now);
      s.moves.push({ t0: m.t1, t1: tl.duration, from, to, f0: m.f1, f1: b.focus ?? m.f1 });
    }
  });
  const r = rng(seed + 401);
  const side = shots.map(() => (r() < 0.5 ? -1 : 1));

  const per = (p: PictureSource): readonly [number, number] => {
    const ai = p.w / p.h;
    return ai > o.rect.w / o.rect.h ? [1 / (o.rect.h * ai), 1 / o.rect.h] : [1 / o.rect.w, ai / o.rect.w];
  };
  /** Camera of a shot at time t, kept inside the picture. */
  const camera = (i: number, t: number): { cam: [number, number, number, number]; focus: number } => {
    const s = shots[i]!;
    const m = s.moves.filter((x) => t >= x.t0).at(-1) ?? s.moves[0]!;
    const end = Math.min(m.t1, s.t1);
    const long = end - m.t0 > 6 ? end : end;
    // the last move settles a little before the film ends, so the final image rests
    const u = clamp((t - m.t0) / Math.max(0.5, (i === shots.length - 1 && m === s.moves.at(-1) ? long - 0.6 : long) - m.t0));
    const k = s.moves.length > 1 && m !== s.moves[0] ? easeInOut(clamp((t - m.t0) / Math.min(2.6, Math.max(1.2, end - m.t0)))) : lerp(u, smoothstep(0, 1, u), 0.55);
    const z = Math.exp(lerp(Math.log(m.from[2]), Math.log(m.to[2]), k)) * (o.zoom ?? 1);
    const [px, py] = per(s.pic);
    const hx = (px * o.rect.w) / 2 / z + 0.006;
    const hy = (py * o.rect.h) / 2 / z + 0.004;
    const D = tl.duration;
    const x = lerp(m.from[0], m.to[0], k) + drift(t, D, 11 + i, 0.0026 * o.sway);
    const y = lerp(m.from[1], m.to[1], k) + drift(t, D, 23 + i, 0.0018 * o.sway);
    const keep = (v: number, h: number) => (h >= 0.5 ? 0.5 : clamp(v, h, 1 - h));
    return { cam: [keep(x, hx), keep(y, hy), z, drift(t, D, 31 + i, 0.0016 * o.sway)], focus: lerp(m.f0, m.f1, smoothstep(0, 1, clamp((t - m.t0) / 1.6))) };
  };
  const one = (i: number, t: number, defocus: number) => {
    const s = shots[i]!;
    const { cam, focus } = camera(i, t);
    const [px, py] = per(s.pic);
    const u = clamp((t - s.t0) / Math.max(1, s.t1 - s.t0));
    const has = s.pic.depth ? 1 : 0;
    const amp = o.depth * (has ? 1 : 0.35);
    const lod = Math.max(0, Math.log2(Math.max(1, (px * s.pic.w) / cam[2])));
    return {
      cam,
      per: [px, py, lod, has],
      par: [side[i]! * (u - 0.5) * 0.030 * amp, 0.004 * amp * Math.sin(u * 3), 0.10 * amp * (u - 0.35), focus],
      foc: [focus, has ? o.blur : 0, 1.1, defocus],
    };
  };
  const at = (t: number): PhotoState & { mix: number } => {
    let i = shots.length - 1;
    while (i > 0 && t < shots[i]!.t0) i--;
    const s = shots[i]!;
    const len = i > 0 ? LENGTH[s.kind] : 0;
    const k = i === 0 ? 1 : len ? clamp((t - s.t0) / len) : 1;
    const crossing = i > 0 && k < 1;
    const haze = crossing && s.kind === 'focus' ? 30 * Math.sin(Math.PI * k) : 0;
    const b = one(i, t, haze);
    const a = crossing ? one(i - 1, t, haze) : b;
    return {
      shot: i,
      mix: crossing ? k : 1,
      pictures: { a: crossing ? shots[i - 1]!.ref : s.ref, b: s.ref },
      uniforms: {
        uRect: [o.rect.x, o.rect.y, o.rect.w, o.rect.h],
        uCamA: a.cam, uPerA: a.per, uParA: a.par, uFocA: a.foc,
        uCamB: b.cam, uPerB: b.per, uParB: b.par, uFocB: b.foc,
      },
    };
  };
  /** Average brightness (0-1, display values) of what is behind a rectangle of the page at time t. */
  const lumaBehind = (rect: { x: number; y: number; w: number; h: number }, t: number): number => {
    let i = shots.length - 1;
    while (i > 0 && t < shots[i]!.t0 + LENGTH[shots[i]!.kind] * 0.5) i--;
    const s = shots[i]!;
    const { cam } = camera(i, t);
    const [px, py] = per(s.pic);
    const map = lumaMap(s.pic);
    let sum = 0;
    let n = 0;
    for (let a = 0; a < 9; a++) for (let b = 0; b < 5; b++) {
      const x = rect.x + (rect.w * a) / 8, y = rect.y + (rect.h * b) / 4;
      sum += map(cam[0] + ((x - o.rect.x) * px) / cam[2], cam[1] + ((y - o.rect.y) * py) / cam[2]);
      n++;
    }
    return sum / n;
  };
  /** The exponent that brings the middle grey of a picture to the middle of the scale: photographs arrive dark, pale and in between. */
  const develop = (i: number): number => {
    const map = lumaMap(shots[Math.max(0, i)]!.pic);
    const l = Array.from({ length: 20 * 36 }, (_, k) => map(((k % 20) + 0.5) / 20, (Math.floor(k / 20) + 0.5) / 36)).sort((a, b) => a - b);
    return clamp(Math.log(0.5) / Math.log(clamp(l[l.length >> 1]!, 0.03, 0.95)), 0.34, 1.6);
  };
  return { shots, at, camera, lumaBehind, develop, kindOf: (i: number) => KIND[shots[i]!.kind] };
};

const maps = new WeakMap<object, (u: number, v: number) => number>();
const lumaMap = (p: PictureSource): ((u: number, v: number) => number) => {
  const known = maps.get(p);
  if (known) return known;
  const w = 48;
  const h = Math.round((48 * p.h) / p.w);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(p.color as CanvasImageSource, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const f = (u: number, v: number) => {
    const i = (Math.min(h - 1, Math.max(0, Math.floor(v * h))) * w + Math.min(w - 1, Math.max(0, Math.floor(u * w)))) * 4;
    return (0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!) / 255;
  };
  maps.set(p, f);
  return f;
};

/** 0 = light letters, 1 = dark letters, decided once per line so that ink never flickers. */
export const inkFor = (blocks: readonly PlacedBlock[], plan: ReturnType<typeof planShots>, tl: SetContext['tl']): Map<number, number> =>
  new Map(blocks.map((b) => {
    const at = tl.beats[b.beat]!;
    return [b.beat, plan.lumaBehind(b.rect, (at.start + at.until) / 2) > 0.5 ? 1 : 0];
  }));

/**
 * Where the author signs: near the foot of the frame, but on the calmest ground that can be found there. Pictures
 * may come from anybody, and a pale signature on a bright window is not a signature.
 */
export const signSpot = (plan: ReturnType<typeof planShots>, tl: SetContext['tl'], blocks: readonly PlacedBlock[], y: number): { x: number; y: number; ink: 'light' | 'dark'; paper: boolean } => {
  const w = 440, h = 104;
  const last = blocks.filter((b) => b.beat === tl.beats.length - 1).at(-1)?.rect;
  const times = [(tl.signature?.in ?? tl.duration - 1.5) + 0.7, tl.duration - 0.2];
  // under a line that is only heard there is a subtitle: then the height is fixed
  const rows = last ? [y, y - 90, y - 180] : [y];
  let best = { x: 540, y, ink: 'light' as 'light' | 'dark', paper: false, score: -1 };
  for (const [r, cy] of rows.entries()) for (const cx of [540, 318, 762]) {
    if (last && cy - h / 2 < last.y + last.h + 24 && cy + h / 2 > last.y - 24) continue;
    const l = times.flatMap((t) => Array.from({ length: 6 }, (_, i) => plan.lumaBehind({ x: cx - w / 2 + (i * w) / 6, y: cy - h / 2, w: w / 6, h }, t)));
    const light = 1 - Math.max(...l), dark = Math.min(...l);
    const score = Math.max(light, dark) - r * 0.05 - (cx === 540 ? 0 : 0.10);
    if (score > best.score) best = { x: cx, y: cy, ink: light >= dark ? 'light' : 'dark', paper: Math.max(light, dark) < 0.46, score };
  }
  return best.paper ? { x: best.x, y: best.y, ink: 'dark', paper: true } : best;
};

/** Where the words stand: always inside the area that Facebook and Instagram leave free. */
export const wordBox = (place: unknown, pad = 0): { box: { x: number; y: number; w: number; h: number }; valign: 'top' | 'middle' | 'bottom' } =>
  place === 'low'
    ? { box: { x: 90 + pad, y: 700, w: 900 - pad * 2, h: 500 }, valign: 'bottom' }
    : place === 'middle'
      ? { box: { x: 90 + pad, y: 480, w: 900 - pad * 2, h: 560 }, valign: 'middle' }
      : { box: { x: 90 + pad, y: 296, w: 900 - pad * 2, h: 520 }, valign: 'top' };
