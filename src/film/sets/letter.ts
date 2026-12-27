import { clamp, drift, easeInOut, easeOut, lerp, noise1, smoothstep } from '../../core/math.ts';
import { drawPen, nibAt } from '../../core/pen.ts';
import { handOf, LETTER, letterPlan } from '../../core/plans.ts';
import { beatsOfReel } from '../../core/beats.ts';
import { STOCK } from '../gl/pipeline.ts';
import { isShown } from '../type/layout.ts';
import { hexLin } from './common.ts';
import type { SetModule } from './types.ts';

/*
 * A page, a window and a pen that nobody seems to hold. The line is not revealed: it is written,
 * at the speed of a hand, with its doubts and its crossings-out.
 */
const SCENE = /* glsl */ `
uniform vec4 uPage;  // scroll, paper (0 cream 1 squared 2 lined 3 note), rule spacing, first baseline
uniform vec4 uNib;   // x, y, height above the paper, presence
uniform vec3 uInk;
uniform vec4 uCam;   // x, y, zoom, turn
uniform float uSun;
/* what the window lets through: two panes, a bar, and something that moves outside */
float windowLight(vec2 p){
  vec2 q=rot(-.42)*(p-vec2(340.,620.));q.x+=30.*sin(uT*.16);
  float w=smoothstep(-560.,-420.,q.x)*smoothstep(620.,470.,q.x)*smoothstep(-900.,-760.,q.y)*smoothstep(1000.,820.,q.y);
  w*=1.-.80*smoothstep(46.,12.,abs(q.x-30.))-.72*smoothstep(44.,10.,abs(q.y-90.))*(1.-smoothstep(46.,12.,abs(q.x-30.)));
  float lv=fbm3(q*.0052+vec2(uT*.05,sin(uT*.35)*.12));w*=mix(1.,smoothstep(.36,.62,lv),.62);return w;}
vec3 sheet(vec2 q,int kind){
  float fib=fbm(q*.021)*.5+vn(q*vec2(.95,.22))*.22+vn(q*1.35)*.28;vec3 c;
  if(kind==0){c=lin(vec3(.955,.918,.835))*(.86+.24*fib);c*=1.-.035*sin(q.y*.62)*vn(q*.03);c*=1.-.06*smoothstep(.62,.86,fbm(q*.0042+9.));}
  else if(kind==1){c=lin(vec3(.955,.952,.930))*(.90+.17*fib);float s=uPage.z/3.;vec2 g=abs(fract((q-vec2(26.,uPage.w))/s+.5)-.5)*s;float l=smoothstep(2.1,.7,min(g.x,g.y));c=mix(c,lin(vec3(.55,.68,.80)),l*.46*(.7+.3*vn(q*.2)));}
  else if(kind==2){c=lin(vec3(.958,.945,.905))*(.90+.17*fib);float g=abs(fract((q.y-uPage.w-6.)/uPage.z+.5)-.5)*uPage.z;c=mix(c,lin(vec3(.52,.66,.80)),smoothstep(2.4,.8,g)*.55);c=mix(c,lin(vec3(.84,.44,.42)),smoothstep(2.2,.8,abs(q.x-98.))*.6);}
  else{c=lin(vec3(.965,.945,.880))*(.90+.17*fib);float g=abs(fract((q.y-uPage.w-6.)/uPage.z+.5)-.5)*uPage.z;c=mix(c,lin(vec3(.60,.70,.78)),smoothstep(2.2,.8,g)*.32);}
  return c;}
vec3 scene(vec2 px,inout float mask){
  int kind=int(uPage.y+.5);
  vec2 p=rot(uCam.w)*((px-vec2(540.,960.))/uCam.z)+vec2(540.,960.)+uCam.xy;
  vec2 q=vec2(p.x,p.y+uPage.x);
  float sun=windowLight(px);vec3 warm=vec3(1.16,.98,.74),cool=vec3(.60,.66,.76);
  vec3 L=cool*.72+warm*sun*uSun;vec3 col;float on=1.;
  if(kind==3){
    /* the door of a fridge: enamel that remembers every magnet */
    vec3 en=lin(vec3(.80,.835,.83))*(.94+.08*fbm(px*.006));en*=L*(1.-.10*smoothstep(300.,1900.,px.y));
    en+=vec3(.9,.96,1.)*.10*smoothstep(120.,0.,abs(px.x-900.-px.y*.05))*(.6+.4*sun);
    float lift=smoothstep(420.,1560.,p.y);float curl=lift*lift;
    vec2 a=p-vec2(540.,880.);a.x/=1.-.012*curl;float d=sdBox(a,vec2(462.,668.));
    float torn=p.y-(212.+3.5*vn1(p.x*.09)+2.*vn1(p.x*.31)+9.*smoothstep(.32,.5,abs(fract(p.x/44.)-.5)));
    on=smoothstep(1.4,-1.4,d)*smoothstep(-1.2,1.2,torn);
    vec2 so=p-vec2(540.,880.)-vec2(10.+26.*curl,8.+34.*curl);float sh=smoothstep(12.+56.*curl,-(12.+30.*curl),sdBox(so,vec2(456.,664.)));en*=1.-(.52-.20*curl)*sh;
    col=en;L*=1.-.10*curl+.12*smoothstep(1500.,1548.,p.y);}
  if(on>.001){
    vec3 pa=sheet(q,kind)*L*.98;
    vec3 w=words(p);float bleed=soft(p);
    float fine=vn(q*.85)*.6+vn(q*2.1)*.4;float cov=sat(w.x*(1.+.22*(fine-.5))+.05*bleed);mask=w.x*on;
    vec3 ink=uInk*(.62+.5*L)*(1.-.22*smoothstep(.5,.9,fine)*(1.-w.z));
    pa=mix(pa,ink,cov*.965);
    /* wet ink answers the window */
    float g=wordsLod(p+vec2(2.2,2.6),1.).y-wordsLod(p-vec2(2.2,2.6),1.).y;pa+=vec3(1.,.95,.84)*max(g,0.)*w.z*w.x*.55*(.25+sun);
    if(uNib.w>.002){
      /* the shadow meets the pen exactly at the nib */
      vec2 n=p-uNib.xy-vec2(20.,26.)*uNib.z;vec2 sd=normalize(vec2(.90,.436));float s=dot(n,sd),v=abs(sd.x*n.y-sd.y*n.x);
      float r=mix(3.,44.,smoothstep(0.,250.,s));float b=5.+max(s,0.)*.075+22.*uNib.z;
      pa*=1.-uNib.w*(.60-.30*smoothstep(150.,900.,s))*smoothstep(r+b,r-b*.7,v)*smoothstep(-b,b,s);}
    col=mix(col,pa,on);}
  if(kind==3){
    vec2 m=px-vec2(540.,238.);float d=length(m)-43.;col*=1.-.5*smoothstep(22.,-10.,length(m-vec2(9.,13.))-43.);
    float e=length(m)/43.;vec3 mg=vec3(.50,.035,.028)*(.55+.8*sqrt(max(1.-e*e*.8,0.)))*(.6+.6*L.x);mg+=vec3(1.,.93,.86)*.55*smoothstep(12.,3.,length(m-vec2(-14.,-17.)));col=mix(col,mg,smoothstep(1.2,-1.2,d));}
  if(uNib.w>.002){
    vec2 n=p-uNib.xy+vec2(4.,-9.)*uNib.z*6.;vec2 d=normalize(vec2(.55,.835));float s=dot(n,d),v=d.x*n.y-d.y*n.x;
    float r=s<112.?mix(1.6,21.,pow(sat(s/112.),.72)):mix(25.,41.,smoothstep(112.,330.,s));r*=step(0.,s);
    float b=1.+max(s-60.,0.)*.016+5.*uNib.z;float a=smoothstep(r+b,r-b,abs(v))*smoothstep(-b,b,s)*uNib.w;
    if(a>.001){float x=clamp(v/max(r,1.),-1.,1.);float dif=.35+.65*sqrt(max(1.-x*x,0.));float hi=exp(-pow((x+.42)/.13,2.));float rim=exp(-pow((x-.78)/.12,2.));
      vec3 c=vec3(.016,.017,.021)*dif*2.+vec3(.95,.97,1.)*hi*.42*(.35+.65*smoothstep(140.,420.,s))+vec3(.30,.24,.16)*rim*.20;
      vec3 au=vec3(.70,.46,.17)*(.22+.9*dif*dif)+vec3(1.,.90,.66)*hi*1.1;float slit=smoothstep(1.5,.3,abs(v))*smoothstep(8.,14.,s)*smoothstep(74.,68.,s);au*=1.-.85*slit;au*=1.-.7*smoothstep(6.,4.,length(vec2(s-76.,v)));
      if(kind==3)au=vec3(.36,.37,.38)*(.2+dif)+hi*.5;
      c=mix(c,au,max(smoothstep(113.,111.,s),smoothstep(9.,7.,abs(s-318.))));
      col=mix(col,c*(.55+.6*L),a);}}
  return col;}
`;
const PAPERS = ['cream', 'squared', 'lined', 'note'];
const INKS: Record<string, string> = { blue: '#17306f', black: '#17161a', red: '#a3221c' };

export const letter: SetModule = {
  fonts: [],
  build: ({ reel, tl, seed }) => {
    const beats = beatsOfReel(reel);
    const paper = Math.max(0, PAPERS.indexOf(String(reel.props.paper ?? 'cream')));
    const list = reel.props.layout === 'list';
    const plans = beats.map((b, i) => (b.text ? letterPlan(reel, b, i, seed) : null));
    const size = plans.find((p) => p)!.size;
    const lead = size * LETTER.lead;
    const weight = { school: 9.4, elegant: 8.6, quick: 10.8, print: 8.8 }[handOf(reel)] * Math.pow(size / 120, 0.7) * (1 + reel.boost * 0.25);
    // where every scene is written on the page
    const first = LETTER.y + size * 0.72;
    const gap = paper === 0 && !list ? lead * 0.32 : 0;
    let y = first;
    const at = plans.map((p) => {
      if (!p) return y;
      const top = y;
      y += p.lines * lead + gap;
      return top;
    });
    const bottomOf = (i: number) => at[i]! + ((plans[i]?.lines ?? 1) - 1) * lead;
    // the page climbs only when the hand would leave the area that the feed keeps free
    const scrolls: number[] = [];
    beats.forEach((_, i) => {
      const room = i === beats.length - 1 ? 960 : 1010;
      scrolls.push(paper === 3 ? 0 : Math.max(scrolls[i - 1] ?? 0, bottomOf(i) - room));
    });
    const scroll = (t: number): number => {
      let s = scrolls[0]!;
      for (let i = 1; i < beats.length; i++) s = lerp(s, scrolls[i]!, easeInOut(clamp((t - tl.beats[i]!.start + 0.75) / 0.85)));
      return s;
    };
    const color = hexLin(INKS[String(reel.props.ink ?? 'blue')] ?? INKS.blue!);
    const lastInk = Math.max(...tl.beats.map((b, i) => (plans[i] ? b.start + plans[i]!.duration : 0)));

    /** The pen: writes, waits over the page, comes back, and leaves when there is nothing left to say. */
    const pen = (t: number, s: number): [number, number, number, number] => {
      let i = 0;
      while (i < beats.length - 1 && t >= tl.beats[i + 1]!.start - 0.45) i++;
      const p = plans[i];
      const b = tl.beats[i]!;
      const home: [number, number] = [LETTER.x, at[i]!];
      const prev = i > 0 ? plans[i - 1] : null;
      if (!p) return [760, at[i]! - s + 160, 1, 0.9];
      const done = b.start + p.duration;
      if (t < b.start) {
        const u = easeInOut(clamp((t - b.start + 0.45) / 0.45));
        const end = prev ? nibAt(prev, Infinity) : { x: 0, y: 0 };
        const fx = prev ? LETTER.x + end.x + 30 : home[0];
        const fy = prev ? at[i - 1]! + end.y + 40 : home[1];
        return [lerp(fx, home[0] + (p.strokes[0]?.pts[0] ?? 0), u), lerp(fy, home[1] + (p.strokes[0]?.pts[1] ?? 0), u) - s, 0.45 * (1 - u) + 0.1, 1];
      }
      const n = nibAt(p, t - b.start);
      const away = easeOut(clamp((t - done) / 0.6), 2);
      const leave = i === beats.length - 1 ? easeInOut(clamp((t - done - 0.35) / 0.9)) : 0;
      return [LETTER.x + n.x + away * 30 + leave * 620, at[i]! + n.y - s + away * 40 + leave * 520 + 3 * noise1(t * 1.3, 8) * away, n.down ? 0 : 0.12 + away * 0.34 + leave, 1 - smoothstep(0.7, 1, leave)];
    };

    return {
      scene: SCENE,
      ink: 'dark',
      press: 0.6,
      stock: { ...STOCK, exposure: 1.16, bloom: 0.22, threshold: 1.15, halation: 0.08, vignette: 0.42, grain: 0.07, aberration: 0.9 },
      signatureY: clamp(bottomOf(beats.length - 1) - scrolls.at(-1)! + size * 0.35 + 92, 700, 1180),
      signatureX: 690,
      signatureInk: reel.props.ink === 'black' ? 'dark' : 'blue',
      frame: (t) => {
        const D = tl.duration;
        const s = scroll(t);
        const [nx, ny, nh, on] = pen(t, s);
        return {
          textKey: t < lastInk + 2.4 ? `${t.toFixed(3)}` : `dry${s.toFixed(1)}`,
          paintText: (ctx) => {
            plans.forEach((p, i) => {
              if (!p || !isShown(i)) return;
              const now = t - tl.beats[i]!.start;
              if (now <= 0) return;
              drawPen(ctx, p, now, {
                x: LETTER.x, y: at[i]! - s, weight, nib: 0.34,
                color: (k) => `rgb(255,255,${Math.round(255 * Math.exp(-Math.max(0, now - k.t1) / 0.9))})`,
              });
            });
          },
          uniforms: {
            uPage: [s, paper, lead, first],
            uNib: [nx, ny, nh, on],
            uInk: color,
            uCam: [drift(t, D, 1, 7), drift(t, D, 2, 6), 1 + 0.035 * smoothstep(0, D, t), paper === 3 ? 0.008 : -0.014 + drift(t, D, 3, 0.002)],
            uSun: 0.92 + 0.08 * noise1(t * 0.6, 5),
          },
        };
      },
    };
  },
};
