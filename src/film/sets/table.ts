import { clamp, drift, easeInOut, easeOut, noise1, rng, smoothstep } from '../../core/math.ts';
import { beatsOfReel } from '../../core/beats.ts';
import { placesOf } from '../../core/templates-stories.ts';
import { STOCK } from '../gl/pipeline.ts';
import { paintWords } from '../type/layout.ts';
import { keyOf, pageAlpha, pages, wordIn } from './common.ts';
import type { SetModule } from './types.ts';

/*
 * A dining table from the ceiling. Nobody appears. The arithmetic of a family is done with plates.
 */
const N = 13;
const SCENE = /* glsl */ `
uniform vec4 uSeat[${N}];  // x, y, turn, presence (1 laid, 0 gone)
uniform vec4 uKind;        // cloth (0 white, 1 red checks, 2 wood), index of the special plate, its kind (1 child, 2 empty), lamp
uniform vec4 uCam;
vec3 cloth(vec2 p){
  float weave=.5+.5*sin(p.x*1.7)*sin(p.y*1.7);float fold=0.;
  fold+=smoothstep(5.,0.,abs(p.x-540.+3.*vn1(p.y*.01)))*.5;fold+=smoothstep(5.,0.,abs(mod(p.y+120.,640.)-320.))*.4;
  float soft_=fbm3(p*.0032+3.)-.5;
  if(uKind.x<.5){vec3 c=lin(vec3(.840,.800,.735));
    /* damask: a pattern that only the light can read */
    vec2 g=(p-vec2(540.,960.))/132.;g.x+=.5*mod(floor(g.y),2.);vec2 f=fract(g)-.5;float a=atan(f.y,f.x),r=length(f);float fl=smoothstep(.03,-.03,r-.22-.10*cos(a*4.))-smoothstep(.02,-.02,r-.07);c*=1.-.085*fl;
    return c*(.93+.05*weave+.26*soft_)*(1.-.14*fold);}
  if(uKind.x<1.5){vec2 g=step(.5,fract(p/92.));vec3 c=mix(lin(vec3(.93,.90,.85)),lin(vec3(.72,.16,.13)),(g.x+g.y)*.5);return c*(.90+.08*weave+.16*soft_)*(1.-.08*fold);}
  float gr=fbm(vec2(p.x*.045,p.y*.0035)+4.);float ln=smoothstep(.45,.55,fract(gr*7.));vec3 c=mix(lin(vec3(.47,.30,.18)),lin(vec3(.60,.41,.26)),gr)*(1.-.16*ln);
  float pl=smoothstep(2.4,.6,abs(mod(p.x-20.,212.)-106.));return c*(1.-.6*pl)*(.92+.1*vn(p*.4));}
/* one place at the table: plate, cutlery, glass, napkin. h = how far it has been lifted */
void place(vec2 p,vec4 s,int kind,inout vec3 col,float lamp){
  if(s.w<=.002)return;float h=1.-s.w;float a=smoothstep(0.,.45,s.w);float grow=1.+.42*h*h;
  vec2 q=rot(-s.z)*(p-s.xy)/grow;float R=kind==1?68.:92.;if(length(p-s.xy)>300.)return;
  float bl=1.2+26.*h;
  /* shadow first: it slides away from the plate as the plate rises */
  vec2 o=rot(-s.z)*(p-s.xy-vec2(12.,17.)*(1.+6.*h))/grow;col*=1.-(.66-.36*h)*a*smoothstep(R+20.+50.*h,R-22.-20.*h,length(o));
  if(kind!=1){
    /* fork and knife */
    for(int i=0;i<2;i++){float sx=i==0?-1.:1.;vec2 c=q-vec2(sx*(R+27.),4.);float w=i==0?mix(3.2,9.5,smoothstep(-26.,-46.,c.y)):mix(4.2,7.2,smoothstep(0.,-30.,c.y));float d=max(abs(c.x)-w,abs(c.y)-74.);
      if(i==0&&c.y<-44.)d=max(d,-(abs(mod(c.x+2.4,4.8)-2.4)-1.2)*1.);vec2 sc=c-vec2(4.,6.)*(1.+5.*h);col*=1.-.34*a*smoothstep(6.+bl,-3.,max(abs(sc.x)-w,abs(sc.y)-74.));
      float m=.30+.75*smoothstep(6.,-5.,c.x*sx)+.5*exp(-pow((c.y+20.)/26.,2.));col=mix(col,vec3(.52,.53,.55)*m*lamp,a*smoothstep(bl,-bl*.5,d));}
    /* glass: seen from above it is a ring and the light it bends */
    vec2 g=q-vec2(R*.62,-R-34.);float gr=length(g);col*=1.-.20*a*smoothstep(38.+bl,20.,length(g-vec2(8.,11.)));col+=vec3(1.,.95,.86)*.40*a*lamp*smoothstep(17.,3.,length(g-vec2(13.,18.)));
    float ring=smoothstep(2.6+bl*.4,.6,abs(gr-31.))+.5*smoothstep(2.,.5,abs(gr-23.));col=mix(col,vec3(.92,.96,.98)*lamp,a*ring*.55);col+=a*.55*smoothstep(5.,1.,length(g-vec2(-16.,-19.)));
  }
  float r=length(q);float on=smoothstep(bl,-bl,r-R)*a;if(on>.001){
    vec2 n=q/R;float well=smoothstep(R*.70,R*.62,r);float rim=smoothstep(R*.955,R*.985,r);
    float slope=(smoothstep(R*.60,R*.66,r)-smoothstep(R*.70,R*.76,r));float lit=dot(normalize(q+.001),normalize(vec2(-.6,-.8)));
    vec3 c=kind==1?lin(vec3(.96,.73,.20)):lin(vec3(.955,.945,.925));
    c*=1.02+.12*well-.36*slope*lit+.16*rim*lit;
    if(kind!=1){float band=smoothstep(2.2,.7,abs(r-R*.90));c=mix(c,lin(vec3(.16,.27,.52)),band*.9);}
    else{/* a duck, more or less */vec2 d=q-vec2(-2.,6.);float b=min(length(d*vec2(1.,1.25))-23.,length(d-vec2(17.,-21.))-12.5);c=mix(c,lin(vec3(.98,.96,.90)),smoothstep(1.,-1.,b));float bk=length((d-vec2(31.,-19.))*vec2(1.,2.))-6.;c=mix(c,lin(vec3(.86,.32,.16)),smoothstep(1.,-1.,bk));c*=1.-.9*smoothstep(2.6,1.2,length(d-vec2(20.,-24.)));}
    c+=vec3(1.,.97,.9)*.20*smoothstep(.30,.0,length(n-vec2(-.46,-.52)))*(1.-.4*well);
    col=mix(col,c*lamp,on);}
  if(kind==1){/* a small spoon */vec2 c=q-vec2(R+30.,6.);float d=min(max(abs(c.x)-3.6,abs(c.y-14.)-38.),length((c-vec2(0.,-34.))*vec2(1.,.72))-13.);vec2 sc=c-vec2(4.,6.)*(1.+5.*h);col*=1.-.3*a*smoothstep(6.+bl,-3.,min(max(abs(sc.x)-3.6,abs(sc.y-14.)-38.),length((sc-vec2(0.,-34.))*vec2(1.,.72))-13.));col=mix(col,lin(vec3(.22,.50,.74))*lamp*(.9+.3*smoothstep(4.,-4.,c.x)),a*smoothstep(bl,-bl*.5,d));}
}
vec3 scene(vec2 px,inout float mask){
  vec2 p=rot(uCam.w)*((px-vec2(540.,900.))/uCam.z)+vec2(540.,900.)+uCam.xy;
  float d=length((p-vec2(560.,740.))*vec2(1.,.62));float lamp=(.30+1.02*exp(-d*d/(620.*620.)))*uKind.w;
  vec3 warm=vec3(1.10,.97,.79);
  vec2 e=abs(p-vec2(540.,930.))-vec2(516.,1010.);float edge=length(max(e,0.))+min(max(e.x,e.y),0.)-22.;
  vec3 floor_=lin(vec3(.23,.17,.13))*(.6+.6*fbm(vec2(p.x*.02,p.y*.004)))*lamp*.55;
  vec3 col=cloth(p)*lamp;
  /* the words belong to the cloth, so they are woven before anything is put on it */
  vec3 w=words(p);float th=.80+.20*sin(p.x*1.7+p.y*1.7);mask=w.x;
  vec3 ink=uKind.x<.5?lin(vec3(.25,.07,.07)):uKind.x<1.5?vec3(.02,.018,.018):vec3(1.05,.98,.86);
  if(uKind.x>.5&&uKind.x<1.5)col=mix(col,lin(vec3(.94,.92,.87))*lamp,sat(wide(p)*2.4)*.9);
  col=mix(col,ink*mix(lamp,1.,.4),w.x*(.93+.07*th));
  for(int i=0;i<${N};i++){int k=abs(float(i)-uKind.y)<.5?int(uKind.z+.5):0;place(p,uSeat[i],k,col,lamp);}
  col=mix(col*warm,floor_*warm,smoothstep(-2.,2.,edge));col*=1.-.55*smoothstep(-60.,0.,edge)*step(edge,0.)*.35;
  return col;}
`;

/** Seats, in the order in which they stay longest: the head of the table is the last to go. */
const SEATS: [number, number, number][] = [
  [540, 1500, 0], [540, 236, Math.PI], [138, 1190, Math.PI / 2], [942, 1190, -Math.PI / 2], [138, 860, Math.PI / 2], [942, 860, -Math.PI / 2],
  [138, 530, Math.PI / 2], [942, 530, -Math.PI / 2], [138, 1520, Math.PI / 2], [942, 1520, -Math.PI / 2], [138, 200, Math.PI / 2], [942, 200, -Math.PI / 2],
];

export const table: SetModule = {
  fonts: ['ibarra'],
  build: ({ reel, tl, seed }) => {
    const beats = beatsOfReel(reel);
    const n = placesOf(reel);
    const k = reel.textScale;
    // between two rows of plates the words have a narrow lane; when the sides are empty they have the whole table
    const face = { face: { font: 'ibarra' as const, weight: 700 }, align: 'center' as const, valign: 'middle' as const, leading: 1.02 };
    const lane = pages(tl, { x: 262, y: 380, w: 556, h: 720 }, { ...face, min: 82 * k, max: 128 * k, maxLines: 7 });
    const open = pages(tl, { x: 96, y: 400, w: 888, h: 640 }, { ...face, min: 92 * k, max: 138 * k, maxLines: 4 });
    const blocks = lane.map((b, i) => (n[b.beat]! <= 2 && (n[b.beat - 1] ?? 0) <= 4 ? open[i]! : b));
    const r = rng(seed + 11);
    const seats = SEATS.map(([x, y, a]): [number, number, number] => [x + r.range(-7, 7), y + r.range(-9, 9), a + r.range(-0.05, 0.05)]);
    const kind = String(reel.props.last ?? 'plate');
    const last = beats.length - 1;
    // the plate that arrives at the end sits next to whoever is left
    const extra: [number, number, number] | null = kind === 'plate' ? null : [826, 1392, -0.5];
    const laid = (i: number, t: number): number => {
      let v = i < n[0]! ? 1 : 0;
      for (let b = 1; b <= last; b++) {
        const was = i < n[b - 1]!, is = i < n[b]! - (extra && b === last ? Math.max(0, n[b]! - n[b - 1]!) : 0);
        if (was === is) continue;
        const u = clamp((t - tl.beats[b]!.start + 0.62 - (i % 4) * 0.13) / 0.62);
        v = is ? Math.max(v, easeOut(u, 3)) : v * (1 - easeInOut(u));
      }
      return v;
    };
    const cloth = { white: 0, red: 1, wood: 2 }[String(reel.props.cloth ?? 'white')] ?? 0;

    return {
      scene: SCENE,
      ink: cloth === 2 ? 'light' : 'dark',
      stock: { ...STOCK, exposure: 1.10, bloom: 0.25, threshold: 1.05, halation: 0.10, vignette: 0.62, grain: 0.075, aberration: 1 },
      signatureY: 1176,
      signatureInk: cloth === 2 ? 'light' : 'dark',
      frame: (t) => {
        const D = tl.duration;
        const f = (w: Parameters<typeof wordIn>[1]) => wordIn(tl, w, t) * pageAlpha(tl, w.beat, t);
        const s = new Float32Array(N * 4);
        seats.forEach(([x, y, a], i) => s.set([x, y, a, laid(i, t)], i * 4));
        if (extra) s.set([...extra, easeOut(clamp((t - tl.beats[last]!.start - tl.beats[last]!.write - 0.1) / 0.9), 3)], 12 * 4);
        return {
          textKey: keyOf(blocks, f),
          paintText: (ctx) => paintWords(ctx, blocks, f),
          uniforms: {
            uSeat: s,
            uKind: [cloth, extra ? 12 : -1, kind === 'child' ? 1 : 2, 1 + 0.02 * noise1(t * 2.4, 6)],
            uCam: [drift(t, D, 1, 8), drift(t, D, 2, 8), 1.0 + 0.05 * smoothstep(0, D, t), drift(t, D, 3, 0.006)],
          },
        };
      },
    };
  },
};
