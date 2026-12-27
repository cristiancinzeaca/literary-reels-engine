import { clamp, easeOut, noise1, rng, smoothstep } from '../../core/math.ts';
import { STOCK } from '../gl/pipeline.ts';
import { paintWords } from '../type/layout.ts';
import { keyOf, pageAlpha, pages, wordIn } from './common.ts';
import { inkFor, PHOTO_GLSL, planShots, wordBox } from './photo.ts';
import type { SetModule } from './types.ts';

/*
 * A carousel projector in the dining room. The picture is light on a wall: it has a hot centre, soft
 * corners and dust in front of it, and between two memories there is a clunk and a moment of dark.
 */
const RECT = { x: 540, y: 940, w: 1044, h: 1640 };
const SCENE = PHOTO_GLSL + /* glsl */ `
uniform vec4 uGate;   // vertical slip of the slide (px), brightness, lens blur, flutter
vec3 slideFilm(vec3 v){
  /* forty years in a drawer: the blues went first, the blacks turned to wine */
  float l=dot(v,vec3(.30,.56,.14));v=mix(vec3(l),v,1.06);v=pow(v,vec3(.92,.99,1.10));
  v=v*vec3(.985,.93,.82)+vec3(.036,.020,.022);return mix(v,v*vec3(1.06,1.,.88),smoothstep(.35,1.,l)*.8);}
vec3 scene(vec2 px,inout float mask){
  vec2 q=px;q.y+=uGate.x;
  vec2 e=abs(q-uRect.xy)-uRect.zw*.5;float rad=26.;float d=length(max(e+rad,0.))-rad+min(max(e.x,e.y)+rad,0.);
  float soft=2.2+uGate.z*.6+abs(uGate.x)*.05;float win=smoothstep(soft,-soft,d);
  /* the wall, seen by the light that spills from the beam */
  float wall=.80+.32*fbm(px*.011)+.10*vn(px*.35);
  vec3 col=vec3(.030,.022,.017)*wall*(.35+1.5*exp(-max(d,0.)/70.))*uGate.y;
  vec3 v=vec3(0.);
  if(win>.001){
    vec4 f=frameAt(q);v=slideFilm(f.rgb);
    /* hot spot of the lamp */
    vec2 h=(px-vec2(540.,900.))/vec2(760.,1060.);v*=1.06-.30*dot(h,h);
    v*=.965+.05*vn(px*.35)+.02*(fbm(px*.02)-.5);
    col=mix(col,unfilm(clamp(v,0.,1.)*uGate.y),win);
  }
  /* hair and dust on the glass, always the same, always there */
  float hair=smoothstep(2.2,.4,abs(length(px-vec2(884.,1490.))-64.-6.*sin(atan(px.y-1490.,px.x-884.)*3.)))*smoothstep(.1,.5,sin(atan(px.y-1490.,px.x-884.)*1.+2.));
  col*=1.-.45*hair*win;
  float p;float cov=wordsFocus(px,p)*win;mask=cov;
  return printWords(col,px,cov);}
`;

export const slides: SetModule = {
  fonts: ['ibarra'],
  build: (ctx) => {
    const { reel, tl, seed } = ctx;
    const plan = planShots(ctx, { rect: RECT, transition: 'cut', depth: 0.28, blur: 0, sway: 0.35 });
    const { box, valign } = wordBox(reel.props.place, 10);
    const k = reel.textScale;
    const blocks = pages(tl, { ...box, y: box.y + 14 }, { face: { font: 'ibarra', weight: 700 }, min: 84 * k, max: 128 * k, align: 'left', valign, leading: 1.0, maxLines: 4, scale: { close: 1.12 } });
    const ink = inkFor(blocks, plan, tl);
    const r = rng(seed + 91);
    const dust = Array.from({ length: 34 }, () => ({ x: r.range(60, 1020), y: r.range(140, 1750), v: r.range(-9, 14), s: Math.pow(r(), 2) * 7 + 1.4, p: r() * 6.28, k: r.range(0.3, 1) }));
    return {
      scene: SCENE,
      stock: { ...STOCK, exposure: 1, bloom: 0.42, threshold: 0.92, halation: 0.34, vignette: 0.35, grain: 0.12, aberration: 2.4, saturation: 1.02, weave: 0.5, flicker: 0.02 },
      signatureY: valign === 'top' ? Math.min(1176, blocks.at(-1)!.rect.y + blocks.at(-1)!.rect.h + 104) : 1176,
      // a strip of tape, as on the box the slides came in
      signaturePaper: true,
      signatureInk: 'dark',
      frame: (t) => {
        const f = (w: Parameters<typeof wordIn>[1]) => wordIn(tl, w, t, 0.5) * pageAlpha(tl, w.beat, t, 0.4);
        const s = plan.at(t);
        // the carousel: the old slide drops, dark, the new one falls in and the lens hunts for it
        let slip = 0;
        let light = smoothstep(-0.05, 0.12, t);
        let lens = 0;
        plan.shots.forEach((x, i) => {
          if (!i || x.kind !== 'cut') return;
          const u = t - x.t0;
          if (u > -0.2 && u < 0) {
            slip = -900 * Math.pow((u + 0.2) / 0.2, 2);
            light *= 1 - smoothstep(-0.1, -0.02, u);
          } else if (u >= 0 && u < 0.9) {
            light *= smoothstep(0.05, 0.16, u);
            slip = u < 0.3 ? 760 * (1 - easeOut(clamp((u - 0.05) / 0.16), 3)) + 14 * Math.sin(u * 60) * Math.exp(-u * 14) : 0;
            lens = 9 * Math.exp(-u * 5.5) * Math.abs(Math.cos(u * 9));
          }
        });
        const u = s.uniforms;
        const blurred = (v: unknown) => [(v as number[])[0]!, (v as number[])[1]!, (v as number[])[2]!, (v as number[])[3]! + lens];
        const beat = tl.beats.filter((b) => b.text && t >= b.start - 0.3).at(-1)?.index ?? 0;
        const data: number[] = [];
        for (const d of dust) {
          const x = d.x + 26 * noise1(t * 0.3 + d.p, 5);
          const y = (((d.y - d.v * t - 100) % 1700) + 1700) % 1700 + 100;
          const e = 0.05 * d.k * light * (0.5 + 0.5 * Math.sin(t * 1.3 + d.p));
          if (e > 0.004) data.push(x, y, d.s, 0.7, e, e * 0.86, e * 0.62, 1);
        }
        return {
          textKey: keyOf(blocks, f),
          paintText: (c) => paintWords(c, blocks, f),
          pictures: s.pictures,
          sprites: new Float32Array(data),
          uniforms: {
            ...u,
            uFocA: blurred(u.uFocA), uFocB: blurred(u.uFocB),
            uCross: [s.mix, plan.kindOf(s.shot), ink.get(beat) ?? 0, clamp(0.5 + 0.16 * reel.boost, 0, 0.92)],
            uGate: [slip, light * (1 + 0.012 * noise1(t * 9, 2)), lens, 0],
          },
        };
      },
    };
  },
};
