import { clamp, drift, noise1, rng, smoothstep } from '../../core/math.ts';
import { STOCK, type FilmStock } from '../gl/pipeline.ts';
import { paintWords } from '../type/layout.ts';
import { keyOf, pageAlpha, pages, wordIn } from './common.ts';
import { FULL, inkFor, PHOTO_GLSL, planShots, signSpot, wordBox } from './photo.ts';
import type { SetModule } from './types.ts';

/*
 * Cinematic stills with depth. The picture carries the mood; the words come into focus inside it,
 * one line at a time, and leave before the next one arrives.
 */
const SCENE = PHOTO_GLSL + /* glsl */ `
uniform vec4 uLook;   // 0 cinema, 1 analog, 2 noir, 3 archive | breath of the light | leak | _
uniform float uBehind;
vec3 grade(vec3 v,vec2 px){
  float l=dot(v,vec3(.30,.56,.14));int k=int(uLook.x+.5);
  if(k==1){v=mix(vec3(l),v,.80);v=pow(v,vec3(.90,.97,1.10));v=v*vec3(.93,.885,.80)+vec3(.060,.046,.040);v=mix(v,v*vec3(1.05,1.,.90),smoothstep(.3,.9,l));}
  else if(k==2){l=dot(v,vec3(.42,.46,.12));l=mix(l,smoothstep(.02,.92,l),.55);v=vec3(l)*vec3(1.,.985,.955);}
  else if(k==3){l=mix(l,smoothstep(.0,1.,l),.25)*.90+.045;v=vec3(l)*vec3(1.03,.985,.89);}
  else{v=mix(v,v*vec3(.93,1.01,1.07),(1.-smoothstep(.0,.35,l))*.5);v=mix(v,v*vec3(1.03,1.,.95),smoothstep(.45,.95,l)*.6);}
  return v;}
vec3 scene(vec2 px,inout float mask){
  vec4 f=frameAt(px);
  vec3 v=grade(f.rgb,px)*uLook.y;
  /* a leak of light through the back of an old camera */
  if(uLook.z>0.){float e=smoothstep(420.,-160.,px.x+260.*(vn(vec2(px.y*.0016,uT*.13))-.5));v=1.-(1.-v)*(1.-vec3(.95,.42,.14)*e*uLook.z);}
  vec3 col=unfilm(v);
  float p;float cov=wordsFocus(px,p);
  if(uBehind>0.)cov*=1.-smoothstep(uBehind-.03,uBehind+.03,f.w);
  mask=cov;
  return printWords(col,px,cov);}
`;

const LOOKS: Record<string, { id: number; stock: Partial<FilmStock>; ink?: number }> = {
  cinema: { id: 0, stock: { bloom: 0.55, threshold: 0.95, halation: 0.3, vignette: 0.55, grain: 0.085, aberration: 1.6 } },
  analog: { id: 1, stock: { bloom: 0.4, threshold: 0.9, halation: 0.34, vignette: 0.7, grain: 0.12, aberration: 2.6, saturation: 0.95 } },
  noir: { id: 2, stock: { bloom: 0.6, threshold: 0.85, halation: 0, vignette: 0.75, grain: 0.14, aberration: 0.6, saturation: 0 } },
  archive: { id: 3, stock: { bloom: 0.3, threshold: 0.95, halation: 0, vignette: 0.85, grain: 0.16, aberration: 1.2, saturation: 0.6, weave: 2.6, flicker: 0.07, scratches: 0.5 } },
};

export const photograph: SetModule = {
  fonts: ['ibarra'],
  build: (ctx) => {
    const { reel, tl, seed } = ctx;
    const look = LOOKS[String(reel.props.look ?? 'cinema')] ?? LOOKS.cinema!;
    const plan = planShots(ctx, { rect: FULL, transition: 'dissolve', depth: Number(reel.props.depth ?? 0.6), blur: 20, sway: 1 });
    const { box, valign } = wordBox(reel.props.place);
    const k = reel.textScale;
    const blocks = pages(tl, box, {
      face: (role) => ({ font: 'ibarra', weight: role === 'close' ? 700 : 600, italic: false }), min: 80 * k, max: 128 * k, align: 'left', valign, leading: 1.02, maxLines: 4, scale: { hook: 1.06, close: 1.06 },
    });
    const ink = inkFor(blocks, plan, tl);
    const sign = signSpot(plan, tl, blocks, valign === 'bottom' ? 1212 : 1180);
    const r = rng(seed + 57);
    const dust = Array.from({ length: 26 }, () => ({ x: r.range(-60, 1140), y: r.range(120, 1800), v: r.range(4, 15), s: Math.pow(r(), 2.2) * 9 + 1.6, p: r() * 6.28, k: r.range(0.4, 1) }));
    return {
      scene: SCENE,
      stock: { ...STOCK, exposure: 1.1, ...look.stock },
      signatureX: sign.x,
      signatureY: sign.y,
      signatureInk: sign.ink,
      signaturePaper: sign.paper,
      frame: (t) => {
        const f = (w: Parameters<typeof wordIn>[1]) => wordIn(tl, w, t, 0.55) * pageAlpha(tl, w.beat, t, 0.42);
        const s = plan.at(t);
        const beat = tl.beats.filter((b) => b.text && t >= b.start - 0.3).at(-1)?.index ?? 0;
        const data: number[] = [];
        if (look.id !== 3) for (const d of dust) {
          const y = (((d.y - d.v * t) % 1700) + 1700) % 1700 + 100;
          const x = d.x + drift(t, tl.duration, 3, 30) * d.k + 14 * noise1(t * 0.35 + d.p, 4);
          const l = plan.lumaBehind({ x: x - 20, y: y - 20, w: 40, h: 40 }, t);
          const e = d.k * 0.10 * smoothstep(0.03, 0.4, l) * (0.6 + 0.4 * Math.sin(t * 0.9 + d.p));
          if (e > 0.004) data.push(x, y, d.s, 0.75, e, e * 0.93, e * 0.8, 1);
        }
        return {
          textKey: keyOf(blocks, f),
          paintText: (c) => paintWords(c, blocks, f),
          pictures: s.pictures,
          sprites: data.length ? new Float32Array(data) : undefined,
          uniforms: {
            ...s.uniforms,
            uCross: [s.mix, plan.kindOf(s.shot), ink.get(beat) ?? 0, clamp(0.55 + 0.16 * reel.boost, 0, 0.92)],
            uLook: [look.id, 1 + 0.012 * noise1(t * 1.7, 3), look.id === 1 ? 0.22 + 0.2 * noise1(t * 0.5, 9) : 0, 0],
            uBehind: Number(reel.props.behind ?? 0),
          },
        };
      },
    };
  },
};
