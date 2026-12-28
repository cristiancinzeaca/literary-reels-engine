import { clamp, drift, noise1, smoothstep } from '../../core/math.ts';
import { STOCK } from '../gl/pipeline.ts';
import { paintWords } from '../type/layout.ts';
import { keyOf, pageAlpha, pages } from './common.ts';
import { SAFE, type SetModule } from './types.ts';

/*
 * Night fog over the sea. The words are always there; you only see them when the light goes by.
 * The beam really turns: in front it fans over our heads, behind it thins out along the horizon.
 */
const LAMP = [758, 1006] as const;

const SCENE = /* glsl */ `
uniform vec4 uBeam;   // front angle, front strength, back angle, back strength
uniform vec4 uCam;    // drift x,y, zoom, flash
uniform float uHold;  // how much the fog still remembers the light
#define LAMP vec2(758.,1006.)
#define HOR 1252.

float beam(float a,float phi,float w){float d=(a-phi)/w;return exp(-d*d);}

vec3 scene(vec2 px,inout float mask){
  vec2 c=vec2(540.,960.);vec2 p=(px-c)/uCam.z+c+uCam.xy;
  vec2 q=p-LAMP;float r=length(q);float a=atan(-q.y,q.x); /* 0 right, PI left, up positive */
  if(a<-1.5708)a+=TAU;
  float fogA=fbm(p*.0021+vec2(uT*.045,uT*.012));float fogB=fbm(p*.0052+vec2(-uT*.09,uT*.03)+fogA*1.6);
  float fog=.35+1.05*fogA*fogB*2.1;
  /* sky */
  float h=sat(p.y/HOR);
  vec3 sky=mix(vec3(.0045,.0085,.0165),vec3(.017,.032,.047),pow(h,2.2));
  sky+=vec3(.020,.030,.040)*smoothstep(900.,0.,length((p-vec2(170.,190.))*vec2(1.,1.2)))*(.35+fogA);
  vec3 col=sky*(.62+.8*fogA);
  /* sea */
  float sea=smoothstep(HOR-1.5,HOR+1.5,p.y);
  if(sea>0.){
    float dep=54./(p.y-HOR+5.);vec2 w=vec2((p.x-540.)*dep*.018,dep*6.4);
    float n1=fbm(w*vec2(1.15,1.)+vec2(uT*.16,uT*.62));float n2=vn(w*vec2(5.,3.4)+vec2(-uT*.7,uT*1.5));
    float near=smoothstep(HOR+120.,1900.,p.y);
    float n3=vn(w*vec2(21.,13.)+vec2(uT*1.1,uT*2.6))*.6+vn(w*vec2(47.,29.)+vec2(-uT*1.4,uT*3.4))*.4;
    n2=mix(n2,n2*.55+n3*.45,near);
    float crest=smoothstep(.50,.86,n1*.70+n2*.34);crest*=mix(1.,.35+1.3*smoothstep(.35,.75,n3),near);
    vec3 s=vec3(.0038,.0088,.0125)*(.55+1.5*n1)+vec3(.014,.026,.034)*crest;
    /* the lamp breaks up on the water */
    float gl=exp(-pow((p.x-LAMP.x+(n1-.5)*90.)/(16.+(p.y-HOR)*.20),2.))*smoothstep(.46,.72,n2*.65+n1*.4)*mix(1.,.25+1.5*smoothstep(.42,.72,n3),near);
    s+=vec3(1.,.80,.52)*gl*(.10+.55*uCam.w+.16*uBeam.w)*exp(-(p.y-HOR)*.0016);
    float over=exp(-pow((a+uBeam.x*.0)*.0,2.))*uCam.w;s+=vec3(.65,.60,.48)*over*crest*.075;
    col=mix(col,s,sea);
    /* sea mist hides the horizon */
    col+=vec3(.030,.044,.054)*exp(-abs(p.y-HOR)/58.)*(.5+fogA);
  }
  /* headland */
  float rock=HOR+10.-70.*smoothstep(560.,735.,p.x)*smoothstep(1130.,860.,p.x)-18.*vn1(p.x*.045)*smoothstep(520.,640.,p.x)-10.*vn1(p.x*.15);
  float ra=smoothstep(-1.5,1.5,p.y-rock)*smoothstep(500.,560.,p.x)*smoothstep(HOR+26.+7.*vn1(p.x*.08+uT*.8),HOR+18.,p.y);
  col=mix(col,vec3(.0042,.0055,.0072)*(1.+1.6*vn(p*.08))+vec3(.05,.045,.034)*uCam.w*.4*vn(p*.11),ra);
  /* tower */
  float ty=(p.y-LAMP.y-17.)/(HOR-52.-LAMP.y-17.);float hw=mix(15.,27.,sat(ty));
  float tw=smoothstep(1.4,-1.4,abs(q.x)-hw)*smoothstep(-1.,1.,p.y-LAMP.y-17.)*smoothstep(HOR-34.,HOR-42.,p.y);
  if(tw>0.){float k=q.x/hw;float band=step(.5,fract(ty*2.5+.25));
    vec3 wl=mix(vec3(.40,.42,.42),vec3(.20,.045,.035),band)*(.052*(1.-.62*k)+.13*uCam.w)*(.8+.3*vn(p*.2));
    wl+=vec3(1.,.72,.40)*.30*smoothstep(3.6,2.4,abs(q.x+2.))*(smoothstep(6.,5.,abs(p.y-LAMP.y-78.))+smoothstep(6.,5.,abs(p.y-LAMP.y-150.)));
    col=mix(col,wl,tw);}
  /* gallery, lantern room, dome */
  float gal=sdBox(q-vec2(0.,17.),vec2(24.,2.6));float lan=sdBox(q-vec2(0.,1.),vec2(12.5,14.));float dome=max(length((q-vec2(0.,-14.))*vec2(1.,1.12))-14.,q.y+13.);
  col=mix(col,vec3(.010,.011,.012),smoothstep(1.2,-1.2,min(gal,dome)));
  float bars=smoothstep(1.7,.6,abs(abs(q.x)-6.));
  col=mix(col,vec3(1.,.84,.56)*(1.1+9.*uCam.w+1.6*uBeam.w)*(1.-.75*bars),smoothstep(1.2,-1.2,lan));
  /* light in the fog */
  float up=smoothstep(-.10,.05,a)*smoothstep(PI+.10,PI-.05,a);
  float w=.085+.115*sin(clamp(uBeam.x,0.,PI));
  float f=beam(a,uBeam.x,w);float core=beam(a,uBeam.x,w*.36);
  float reach=1./(1.+r*.00065);
  vec3 lc=vec3(1.,.88,.66);
  float shaft=(f*.62+core*.5)*uBeam.y*reach*fog*smoothstep(8.,46.,r)*up;
  /* dusty structure inside the shaft */
  shaft*=.72+.56*vn(vec2((a-uBeam.x)*24.,r*.0035-uT*.25));
  col+=lc*shaft*.235;
  float b=exp(-pow((a-uBeam.z)/.020,2.))+exp(-pow((a-uBeam.z)/.055,2.))*.4;
  col+=lc*b*uBeam.w*exp(-r/330.)*fog*.20*smoothstep(8.,40.,r);
  col+=lc*(exp(-r/34.)*(.55+3.4*uCam.w)+exp(-r/190.)*(.030+.30*uCam.w)+uCam.w*.014);
  /* the words: mist that catches the light, then lets it go */
  vec2 tp=p-vec2(uCam.x,uCam.y)*.55;
  vec3 wd=words(tp);float halo=wide(tp),near=soft(tp);
  float wisp=.42+.98*fbm(tp*.0085+vec2(uT*.10,-uT*.03));
  float hit=beam(a,uBeam.x,w*1.55)*uBeam.y;
  float lit=wd.x*(uHold*.60*wisp+hit*2.1);
  mask=wd.x;
  col=col*(1.-wd.x*.30)+vec3(1.,.93,.78)*lit+vec3(.95,.86,.70)*(halo*.060+near*.045)*(uHold*.6+hit*2.2);
  return col;
}`;

export const lighthouse: SetModule = {
  fonts: ['cormorant', 'ibarra'],
  build: ({ reel, tl }) => {
    const box = { x: SAFE.x + 25, y: SAFE.y + 26, w: SAFE.w - 50, h: 610 };
    const blocks = pages(tl, box, { face: { font: 'cormorant', weight: 700 }, min: 92 * reel.textScale, max: 166 * reel.textScale, align: 'left', valign: 'middle', leading: 0.94 });
    const D = tl.duration;
    const written = tl.beats.filter((b) => b.text);
    // every line is announced by one pass of the light, left to right, as we read
    const passes = written.map((b) => ({ from: b.start - 0.32, to: b.start + (b.role === 'hook' ? 0.62 : 0.85) }));
    const angles = (t: number) => {
      let front = Math.PI + 1;
      let strength = 0;
      for (const p of passes) {
        const u = (t - p.from) / (p.to - p.from);
        if (u > -0.35 && u < 1.35) {
          front = Math.PI * (1.09 - 1.18 * clamp(u, -0.35, 1.35));
          strength = smoothstep(-0.35, 0, u) * (1 - smoothstep(1, 1.35, u));
        }
      }
      // between passes the light is on the far side, sweeping back along the horizon
      let i = passes.findIndex((p) => t < p.from);
      const prev = i === 0 ? passes.at(-1)!.to - D : passes[(i < 0 ? passes.length : i) - 1]!.to;
      const next = i < 0 ? passes[0]!.from + D : passes[i]!.from;
      const v = clamp((t - prev) / (next - prev || 1));
      const back = strength > 0.6 ? 0 : 1;
      return { front, strength, back: v < 0.5 ? 0.02 + 0.05 * v : Math.PI - 0.02 - 0.05 * (1 - v), bs: back * (0.35 + 0.65 * Math.abs(Math.cos(v * Math.PI))) };
    };
    return {
      scene: SCENE,
      stock: { ...STOCK, exposure: 1.75, bloom: 0.75, threshold: 0.6, halation: 0.24, vignette: 0.7, grain: 0.115, aberration: 1.8, saturation: 0.92, lift: [0.001, 0.003, 0.007] },
      signatureX: 430, // on the open sea, clear of the tower
      signatureY: 1160,
      press: 0.15,
      frame: (time) => {
        const t = time;
        const g = angles(t);
        const facing = Math.exp(-Math.pow((g.front - Math.PI / 2) / 0.17, 2)) * g.strength;
        const word = (w: { beat: number; x: number; y: number; w: number }) => {
          const b = tl.beats[w.beat]!;
          const p = passes[written.indexOf(b)]!;
          // the moment the light crosses this word
          const ang = Math.atan2(LAMP[1] - w.y, w.x + w.w / 2 - LAMP[0]);
          const u = (1.09 - ang / Math.PI) / 1.18;
          const at = p.from + u * (p.to - p.from);
          return smoothstep(at - 0.12, at + 0.14, t) * pageAlpha(tl, w.beat, t, 0.55);
        };
        const cur = [...written].reverse().find((b) => t >= b.start - 0.3) ?? written[0]!;
        const age = Math.max(0, t - cur.start - 0.6);
        return {
          textKey: keyOf(blocks, word),
          paintText: (ctx) => paintWords(ctx, blocks, word),
          uniforms: {
            uBeam: [g.front, g.strength, g.back, g.bs],
            uCam: [drift(t, D, 1, 7), drift(t, D, 2, 9) + 5 * Math.sin((t / D) * Math.PI * 8), 1 + 0.03 * (0.5 - 0.5 * Math.cos((t / D) * Math.PI * 2)), facing],
            uHold: 0.72 + 0.42 * Math.exp(-age * 0.75) + 0.03 * noise1(t * 1.2, 3),
          },
        };
      },
    };
  },
};
