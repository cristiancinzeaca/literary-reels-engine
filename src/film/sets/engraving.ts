import { clamp, drift, easeInOut, smoothstep } from '../../core/math.ts';
import { STOCK } from '../gl/pipeline.ts';
import { paintWords } from '../type/layout.ts';
import { hexLin, keyOf, pageAlpha, pages, wordIn } from './common.ts';
import { PHOTO_GLSL, planShots } from './photo.ts';
import type { SetModule } from './types.ts';

/*
 * A plate from a book nobody has opened in a century. The burin follows the relief of the scene (its
 * distance map), so the lines bend around things as an engraver would bend them, and they stay on the
 * plate when the camera moves.
 */
const PLATE = { top: { x: 540, y: 1168, w: 952, h: 1180 }, low: { x: 540, y: 560, w: 952, h: 860 } } as const;
const SCENE = PHOTO_GLSL + /* glsl */ `
uniform vec4 uCut;     // progress of the engraving, light x, light y, strength of the moving light
uniform vec4 uAccent;  // colour, strength
uniform vec2 uTone;    // how each picture has to be developed
float line(float u,float along,float w,float gap,float s){
  float id=floor(u);u+=.55*(vn(vec2(along*.007,id*.61+s))-.5)*(1.-w)*.6;
  w*=.86+.30*hash1(id+s*17.)*vn(vec2(along*.02,id+s));float f=abs(fract(u)-.5)*2.;float aa=1.9/gap;return smoothstep(w+aa,w-aa,f)*step(.02,w);}
float burin(sampler2D pic,sampler2D dep,vec2 px,vec4 cam,vec4 per,vec4 par,float tone,out vec3 tint){
  vec3 b=behind(dep,px,cam,per,par);vec2 q=b.xy;float z=b.z;
  vec3 v=textureLod(pic,q,per.z+1.6).rgb;vec3 W=vec3(.34,.52,.14);
  tint=v;
  /* an engraver opens the shadows and separates each thing from what is behind it */
  float l=pow(max(dot(v,W),0.),tone),m=pow(max(dot(textureLod(pic,q,6.6).rgb,W),0.),tone);
  l=mix(l,l*.50/max(m,.16),.55);l+=(l-mix(m,.5,.55))*.45;
  float d=length(px-uCut.yz);l*=1.+uCut.w*(exp(-d*d/110000.)-.25);
  l=smoothstep(.06,.86,l);
  float t=1.-l;
  /* coordinates engraved on the plate, not on the lens */
  vec2 P=(q-.5)/per.xy;float gap=9.2;
  float e=.0045;float zx=textureLod(dep,q+vec2(e,0.),1.).r-textureLod(dep,q-vec2(e,0.),1.).r,zy=textureLod(dep,q+vec2(0.,e),1.).r-textureLod(dep,q-vec2(0.,e),1.).r;
  float relief=z*520.;
  float a=line((P.y+relief*.34+P.x*.05)/gap,P.x,clamp(t*1.02,0.,.93),gap,1.);
  float c=line((P.x*.80+P.y*.60+relief*.2)/gap,P.x*-.6+P.y*.8,clamp((t-.46)*1.35,0.,.86),gap,5.);
  float g=line((P.x*.62-P.y*.78)/gap,P.x*.78+P.y*.62,clamp((t-.76)*1.9,0.,.8),gap,9.);
  float edge=smoothstep(.022,.075,length(vec2(zx,zy)));
  float ink=max(max(a,c),max(g,edge*.85));
  /* the plate is cut from the middle outwards */
  float r=length(P/vec2(560.,760.))+.35*(vn(P*.006+3.)-.5);
  return ink*smoothstep(r-.02,r+.16,uCut.x*1.75);}
vec3 scene(vec2 px,inout float mask){
  /* rag paper: laid lines, foxing, a darker edge */
  float fib=fbm(px*.018)*.5+vn(px*vec2(.5,.09))*.25+vn(px*.9)*.25;
  vec3 paper=lin(vec3(.902,.858,.765))*(.86+.24*fib);paper*=1.-.05*smoothstep(.4,.0,abs(fract(px.x/34.)-.5));
  float fox=smoothstep(.66,.80,fbm(px*.0052+11.));paper=mix(paper,paper*vec3(.93,.80,.62),fox*.6);
  vec2 vg=(px-vec2(540.,960.))/vec2(540.,960.);paper*=1.-.22*pow(max(abs(vg.x),abs(vg.y)),6.);
  vec3 col=paper;vec3 inkc=vec3(.020,.017,.016);
  vec2 e=abs(px-uRect.xy)-uRect.zw*.5;float box=max(e.x,e.y);
  /* the press leaves its mark */
  col*=1.-.10*smoothstep(3.,0.,abs(box-22.));col*=1.+.05*smoothstep(26.,14.,box);
  if(box<0.){
    vec3 ta,tb;float k=uCross.x,ink;
    if(k>=1.)ink=burin(uPicB,uDepB,px,uCamB,uPerB,uParB,uTone.y,tb);
    else if(k<=0.){ink=burin(uPicA,uDepA,px,uCamA,uPerA,uParA,uTone.x,tb);}
    else{float A=burin(uPicA,uDepA,px,uCamA,uPerA,uParA,uTone.x,ta),B=burin(uPicB,uDepB,px,uCamB,uPerB,uParB,uTone.y,tb);float n=vn(px*.035);float m=smoothstep(n-.08,n+.08,k*1.16-.08);ink=mix(A,B,m);tb=mix(ta,tb,m);}
    /* a wash of colour laid by hand on whatever gives light */
    if(uAccent.w>0.){float warm=smoothstep(.42,.86,dot(tb,vec3(.4,.4,.2)));col=mix(col,col*uAccent.rgb*1.6,warm*uAccent.w*smoothstep(.5,1.,uCut.x)*(.82+.3*fib));}
    ink*=.93-.25*smoothstep(.55,.8,vn(px*.21)*.6+vn(px*.03)*.4);
    col=mix(col,inkc,ink);
  }
  col=mix(col,inkc,smoothstep(1.6,.4,abs(box-1.))*.8);
  vec3 w=words(px);float worn=smoothstep(.72,.86,vn(px*.33)*.55+fbm(px*.05)*.45);mask=w.x;
  return mix(col,inkc,w.x*(1.-.22*worn));}
`;

export const engraving: SetModule = {
  fonts: ['ibarra', 'fell'],
  build: (ctx) => {
    const { reel, tl } = ctx;
    const low = reel.props.place === 'low';
    const rect = low ? PLATE.low : PLATE.top;
    const plan = planShots(ctx, { rect, transition: 'dissolve', depth: 0.7, blur: 0, sway: 0.8, zoom: 1 });
    const k = reel.textScale;
    const box = low ? { x: 80, y: 1020, w: 920, h: 215 } : { x: 80, y: 282, w: 920, h: 268 };
    const blocks = pages(tl, box, { face: { font: 'ibarra', weight: 700 }, min: 76 * k, max: 118 * k, align: 'center', valign: 'middle', leading: 1.0, maxLines: 3 });
    // the label of the author goes where it covers least: sky, water, ground, never a face
    const spot = (): { x: number; y: number } => {
      const w = 460, h = 120;
      const times = [(tl.signature?.in ?? tl.duration - 1.5) + 0.7, tl.duration - 0.2];
      let best = { x: 540, y: low ? 960 : 1196, score: -9 };
      for (const [r, y] of (low ? [960, 820, 680, 540, 430, 340] : [1196, 1060, 920, 780]).entries()) for (const x of [540, 340, 740]) {
        const l = times.flatMap((t) => Array.from({ length: 24 }, (_, i) => plan.lumaBehind({ x: x - w / 2 + ((i % 8) * w) / 8, y: y - h / 2 + (Math.floor(i / 8) * h) / 3, w: w / 8, h: h / 3 }, t)));
        const score = l.reduce((a, b) => a + b, 0) / l.length - (Math.max(...l) - Math.min(...l)) * 0.9 - r * 0.02 - (x === 540 ? 0 : 0.04);
        if (score > best.score) best = { x, y, score };
      }
      return best;
    };
    const sign = spot();
    const accent = /^#[0-9a-f]{6}$/i.test(String(reel.props.accent ?? '')) ? hexLin(String(reel.props.accent)) : null;
    const D = tl.duration;
    const tones = plan.shots.map((_, i) => plan.develop(i));
    return {
      scene: SCENE,
      ink: 'dark',
      stock: { ...STOCK, exposure: 1.02, bloom: 0.12, threshold: 1.4, halation: 0, vignette: 0.35, grain: 0.06, aberration: 0.4, saturation: 1, weave: 0.3, flicker: 0.004 },
      signatureX: sign.x,
      signatureY: sign.y,
      signatureInk: 'dark',
      signaturePaper: true,
      frame: (t) => {
        const f = (w: Parameters<typeof wordIn>[1]) => wordIn(tl, w, t, 0.35) * pageAlpha(tl, w.beat, t);
        const s = plan.at(t);
        const u = t / D;
        return {
          textKey: keyOf(blocks, f),
          paintText: (c) => paintWords(c, blocks, f),
          pictures: s.pictures,
          uniforms: {
            ...s.uniforms,
            uCross: [s.mix, 1, 1, 0],
            uTone: [tones[Math.max(0, s.mix < 1 ? s.shot - 1 : s.shot)]!, tones[s.shot]!],
            uCut: [0.30 + 0.70 * easeInOut(clamp((t + 0.35) / 2.1)), rect.x + 300 * Math.sin(u * 4.2 - 1.2) + drift(t, D, 3, 40), rect.y - 120 + 190 * Math.cos(u * 3.1), 0.42 * smoothstep(0.8, 2.6, t)],
            uAccent: accent ? [...accent, 0.9] : [1, 1, 1, 0],
          },
        };
      },
    };
  },
};
