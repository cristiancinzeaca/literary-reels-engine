import { drift, easeInOut, easeOut, noise1, rng, smoothstep } from '../../core/math.ts';
import type { Stroke } from '../../core/typing.ts';
import { TYPING_COLS } from '../../core/typing.ts';
import { STOCK } from '../gl/pipeline.ts';
import { applyFace, isShown } from '../type/layout.ts';
import type { SetModule } from './types.ts';

/*
 * The camera rides on the carriage: the page stays put and the machine slides under it.
 * Every key throws a typebar, lifts the ribbon, dents the paper and nudges the lens.
 */
const PITCH = 37;
const ROW = 108;
const LEFT = 540 - (TYPING_COLS * PITCH) / 2;
const BASE = 1150; // baseline of the line being typed, on screen
const FIRST = 430; // baseline of row 0, on the page

const SCENE = /* glsl */ `
uniform vec4 uType;   // typing point x, baseline y, page scroll, kick
uniform vec4 uBar;    // ribbon lift, bar angle, bar travel 0..1, second bar travel
uniform vec4 uView;   // offset x,y, zoom, roll
uniform vec2 uLamp;
uniform float uMacro; // how close the lens is: from very near only the line being typed is sharp
uniform float uWin;   // how much of a long page has already left the texture of the words, in px

vec3 lampAt(vec2 p){
  vec2 d=(p-uLamp)/vec2(690.,760.);float r=dot(d,d);
  vec3 warm=vec3(1.,.775,.525)*(1.95*exp(-r*1.3)+.085*exp(-r*.25));
  vec3 night=vec3(.22,.34,.60)*.105*smoothstep(-200.,1300.,p.x)*(1.1-.0003*p.y);
  return warm+night+.012;}

vec3 page(vec2 p,inout float mask){
  float yb=uType.y;
  /* the sheet leans away from us and curls under the platen */
  float up=(yb-p.y)*.001;
  vec2 q=vec2(540.+(p.x-540.)*(1.+up*.075),yb-(yb-p.y)*(1.+up*.055));
  float yp=q.y+uType.z;
  vec2 tp=vec2(q.x,yp);
  float fib=vn(tp*vec2(.55,.21))*.5+vn(tp*vec2(.16,.62)+40.)*.5;float cloud=fbm(tp*.0055);
  vec3 sheet=lin(vec3(.905,.88,.825))*(.86+.20*cloud)*(.955+.09*fib);
  /* it was folded in three once */
  float f1=abs(yp-590.);sheet*=1.-.10*smoothstep(3.,0.,f1)+.05*smoothstep(26.,3.,f1)*step(yp,590.);
  float bumpx=(vn(tp*.42+vec2(.6,0.))-vn(tp*.42))*.10;
  float far=max(smoothstep(520.,960.,yb-p.y),uMacro*smoothstep(34.,150.,yb-p.y));
  vec2 wp=(tp-vec2(0.,uWin))/vec2(1080.,1920.);float inside=step(0.,wp.y)*step(wp.y,1.);
  vec4 t=texture(uText,wp)*inside;
  float cov=t.a,press=t.g;
  if(far>0.){vec4 tb=textureLod(uText,wp,far*mix(1.6,3.1,uMacro))*inside;cov=mix(cov,tb.a,far);press=mix(press,tb.g,far);}
  /* ribbon ink: cloth weave, dry edges, a heavier bite where the key fell harder */
  float weave=.5+.5*sin(tp.y*2.05+sin(tp.x*.9)*.6);
  float dry=vn(tp*.62)*.6+vn(tp*1.7+7.)*.4;
  float ink=cov*smoothstep(.16,.52,press*1.05-.42*dry-.10*weave*(1.-press)+cov*.12);
  mask=max(mask,cov*step(.05,press));
  vec3 black=lin(vec3(.105,.095,.11)),red=lin(vec3(.70,.10,.075));
  vec3 a=mix(sheet,mix(black,red,smoothstep(.35,.65,t.b)),ink*(.78+.22*press));
  /* the letter is also a dent */
  float e=1.5;vec2 gs=vec2(texture(uText,wp+vec2(e/1080.,0.)).a-cov,texture(uText,wp+vec2(0.,e/1920.)).a-cov)*inside;
  float dent=dot(gs,vec2(.55,.84))*.16*(1.-far);
  vec3 L=lampAt(p)*(1.+bumpx+dent);
  /* roll-off around the platen and the shadow of the machine on the paper */
  float roll=smoothstep(yb+96.,yb+4.,p.y);L*=mix(.10,1.,roll);
  float sh=smoothstep(250.,40.,abs(p.x-uType.x-26.))*smoothstep(yb-30.,yb+26.,p.y);L*=1.-.55*sh;
  return a*L;}

/* lathe-dark metal with one lamp in it */
vec3 steel(vec2 p,float n,float gl){float s=.5+.5*vn(vec2(p.x*.9,p.y*.03));return (vec3(.30,.305,.32)*(.35+.65*s)*(.35+.65*n)+gl)*lampAt(p)*.62;}

vec3 scene(vec2 px,inout float mask){
  vec2 c=vec2(540.,900.);vec2 p=rot(uView.w)*(px-c)/uView.z+c+uView.xy;
  vec3 col=page(p,mask);
  float xt=uType.x,yb=uType.y;vec2 m=p-vec2(xt,yb+uType.w*3.);
  float depth=smoothstep(60.,620.,m.y); /* further from the focal plane */
  /* --- machine --- */
  float body=smoothstep(118.,150.,m.y+10.*cos(m.x*.004));
  if(body>0.){
    vec3 dark=vec3(.010,.0105,.013)*(1.+2.*lampAt(p));
    /* type basket: a fan of hammers waiting their turn */
    vec2 b=m-vec2(0.,26.);float r=length(b),an=atan(b.x,b.y); /* 0 = straight down */
    float N=.0545;float id=floor(an/N+.5),fa=(an/N+.5)-id-.5;
    float soft_=mix(.05,.20,depth);
    vec3 k=dark;
    if(abs(an)<1.22&&r>238.){
      float w=.21;float bar=smoothstep(w+soft_,w-soft_*.6,abs(fa))*smoothstep(238.,250.,r);
      float hl=exp(-pow((fa+.05)/.085,2.))*(.35+.65*smoothstep(1.2,.0,abs(an+.55)));
      float lampy=.30+.9*exp(-pow((an+.42)/.5,2.));
      vec3 st=(vec3(.085,.088,.10)+vec3(.62,.55,.45)*hl*lampy)*mix(1.,.30,smoothstep(300.,900.,r));
      /* slug at the end of each bar */
      float slug=smoothstep(238.,246.,r)*smoothstep(302.,292.,r);float sw=smoothstep(.40+soft_,.40-soft_*.5,abs(fa));
      vec3 ss=vec3(.20,.19,.185)*(.5+.8*hash(vec2(id,2.)))*lampy+vec3(.75,.62,.45)*lampy*smoothstep(10.,0.,abs(r-250.))*.55;
      k=mix(k,st*.62,bar);k=mix(k,ss,slug*sw);
    }
    col=mix(col,k,body);
  }
  /* --- ribbon --- */
  {
    float lift=uBar.x*78.*exp(-pow(m.x/92.,2.));
    float yc=94.+.00016*m.x*m.x-lift+2.*sin(m.x*.012);float hh=37.;
    float d=abs(m.y-yc)-hh;float s2=1.4+1.6*smoothstep(150.,600.,abs(m.x));
    float a=smoothstep(s2,-s2,d);
    float v=(m.y-yc)/hh;float weave=.82+.18*sin(p.x*1.9)*sin(p.y*1.9);
    vec3 cloth=mix(vec3(.017,.017,.021),vec3(.235,.022,.018),smoothstep(-.06,.06,v))*weave;
    float sheen=pow(max(1.-abs(v+.35),0.),3.)*.11;
    col=mix(col,(cloth+sheen*vec3(.9,.8,.7))*(lampAt(p)*1.15+.02),a);mask*=1.-a;
  }
  /* --- card plates with the scale engraved on them --- */
  {
    float sx=abs(m.x)-128.;vec2 q=vec2(sx,m.y-47.);float d=sdBox(q,vec2(78.,24.)-9.)-9.;
    float a=smoothstep(1.2,-1.2,d);
    float tick=smoothstep(1.7,.6,abs(fract((m.x+18.5)/37.)-.5)*37.)*step(m.y,47.+(mod(floor((m.x+18.5)/37.),5.)==0.?8.:-4.))*step(24.,m.y);
    float bev=smoothstep(7.,0.,-d);
    vec3 st=steel(p,.75+.25*smoothstep(70.,24.,m.y),bev*.16*step(m.y,47.)+.03);
    st=mix(st,vec3(.012),tick*.85);
    col=mix(col,st,a);mask*=1.-a;
    /* the fork that carries the ribbon */
    float ly=uBar.x*78.;float f=sdBox(vec2(abs(m.x)-31.,m.y-96.+ly),vec2(3.6,50.))-1.5;float fa2=smoothstep(1.2,-1.2,f);
    col=mix(col,steel(p,1.,.10*smoothstep(3.,-3.,abs(m.x)-31.)),fa2);
  }
  /* --- the hammer in flight --- */
  for(int i=0;i<2;i++){
    float tr=i==0?uBar.z:uBar.w;if(tr<=.01)continue;
    float an2=uBar.y*(i==0?1.:-.6);vec2 dir=vec2(sin(an2),cos(an2));
    vec2 o=vec2(0.,26.);float r0=mix(250.,-14.,tr);
    vec2 a0=o+dir*r0,b0=o+dir*820.;vec2 pa=m-a0,ba=b0-a0;float h=sat(dot(pa,ba)/dot(ba,ba));
    float w=mix(8.5,15.,h);float bl=mix(2.,10.,h)+9.*(1.-tr);float d=length(pa-ba*h)-w;
    float a=smoothstep(bl,-bl,d)*mix(.92,.55,1.-tr);
    vec3 st=vec3(.13,.13,.14)*(lampAt(p)*1.3+.05)+vec3(.85,.70,.48)*exp(-pow((dot(pa,vec2(dir.y,-dir.x))+2.)/4.,2.))*.42*lampAt(p);
    vec2 sl=m-(o+dir*(r0+18.));sl=vec2(dot(sl,vec2(dir.y,-dir.x)),dot(sl,dir));float sd=sdBox(sl,vec2(17.,25.))-3.;
    float sa=smoothstep(bl,-bl*.5,sd);st=mix(st,vec3(.24,.235,.23)*(lampAt(p)*1.3+.05),sa);a=max(a,sa*.95);
    col=mix(col,st,a);mask*=1.-a;
  }
  /* lamp haze */
  col+=vec3(1.,.75,.46)*.010*exp(-dot((p-uLamp)/900.,(p-uLamp)/900.));
  return col;
}`;

export const typewriter: SetModule = {
  fonts: ['elite', 'ibarra'],
  build: ({ reel, tl, seed }) => {
    const heading = String(reel.props.heading ?? '').slice(0, TYPING_COLS);
    const offset = heading ? 2 : 0;
    const r = rng(seed + 91);
    const cells = new Map<string, { dx: number; dy: number; rot: number; press: number }>();
    const quirk = (k: string) => {
      let q = cells.get(k);
      if (!q) {
        const h = rng(`${seed}:${k}`);
        q = { dx: h.range(-1.3, 1.3), dy: h.range(-1.8, 1.8), rot: h.range(-0.012, 0.012), press: h.range(0.72, 1) };
        cells.set(k, q);
      }
      return q;
    };
    const keys = tl.strokes.filter((s) => s.kind !== 'return');
    const returns = tl.strokes.filter((s) => s.kind === 'return');
    const widest = Math.max(heading.length, ...keys.map((k) => k.col + 1));
    const hookCols = Math.max(heading.length, ...keys.filter((k) => k.beat === 0).map((k) => k.col + 1));
    const closeCols = Math.max(...keys.filter((k) => k.beat === tl.beats.length - 1).map((k) => k.col + 1));
    const near = Math.min(1.4, 930 / (hookCols * PITCH));
    const wideShot = Math.min(1.24, 930 / (widest * PITCH));
    const last0 = tl.beats.at(-1)!;
    const tight = Math.min(1.44, Math.max(wideShot, 930 / (closeCols * PITCH)));
    const angle = new Map<Stroke, number>(keys.map((k) => [k, r.range(-1.05, 1.05)]));

    const pageY = (row: number) => FIRST + row * ROW;
    /** The words are painted on a canvas of 1920 px. A longer page passes in front of it, a whole row at a time. */
    const windowAt = (row: number) => Math.max(0, Math.ceil((pageY(row) - 1750) / ROW)) * ROW;
    const glyph = (ctx: CanvasRenderingContext2D, ch: string, row: number, col: number, key: string, red: boolean, win: number) => {
      const y = pageY(row) - win;
      if (y < -ROW) return;
      const q = quirk(key);
      ctx.save();
      ctx.translate(LEFT + (col + 0.5) * PITCH + q.dx, y + q.dy);
      ctx.rotate(q.rot);
      applyFace(ctx, { font: 'elite' }, 70);
      ctx.textAlign = 'center';
      ctx.fillStyle = `rgb(255,${Math.round(255 * q.press)},${red ? 255 : 0})`;
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    };

    /** Row and column of the machine at time t, with carriage-return motion. */
    const machine = (t: number) => {
      let row = offset;
      let col = 0;
      for (const s of keys) {
        if (s.t > t) break;
        const k = smoothstep(s.t + 0.012, s.t + 0.05, t);
        row = s.row + offset;
        col = s.col + k;
      }
      let feed = row;
      for (const s of returns) {
        if (t < s.t) break;
        const next = keys.find((k) => k.t > s.t);
        const to = s.ch === 'feed' ? s.row + offset + 2 : (next?.row ?? s.row + 1) + offset;
        const k = easeInOut((t - s.t - 0.03) / 0.26);
        if (!next || t < next.t) {
          feed = s.row + offset + (to - s.row - offset) * easeOut((t - s.t) / 0.2, 2);
          col = (s.col) * (1 - k) + 0 * k;
        }
      }
      return { row: feed, col };
    };

    return {
      scene: SCENE,
      stock: { ...STOCK, exposure: 1.0, bloom: 0.36, threshold: 0.95, halation: 0.14, vignette: 0.95, grain: 0.1, aberration: 1.3, saturation: 0.92, lift: [0.002, 0.004, 0.01], gain: [1, 0.985, 0.95] },
      signatureY: 1112,
      ink: 'dark',
      press: 0.7,
      signatureInk: 'dark',
      frame: (t) => {
        const D = tl.duration;
        const typed = keys.filter((s) => s.t <= t);
        const last = typed.at(-1);
        const since = last ? t - last.t : 9;
        const heavy = last?.kind === 'x' ? 1.35 : last?.kind === 'space' ? 0.25 : 1;
        const kick = heavy * Math.exp(-since * 42);
        const prev = typed.at(-2);
        const m = machine(t);
        const travel = (s: Stroke | undefined) => (s && s.kind !== 'space' ? Math.max(0, 1 - Math.abs(t - s.t - 0.012) / 0.05) : 0);
        const upcoming = keys[typed.length];
        const bar = upcoming && upcoming.t - t < 0.036 ? upcoming : last;
        // three shots without a cut: close on the hook, wide on the letter, close again on what it hides
        const second = tl.beats[1]!.start;
        const out = easeInOut((t - second + 0.5) / 2.6);
        const into = easeInOut((t - last0.start + 1.1) / 2.4);
        // the camera retires and the focus opens again just before the page moves up to leave room for the signature
        const signs = tl.signature?.in ?? D;
        const feed = returns.find((s) => s.ch === 'feed')?.t ?? signs;
        const back = easeInOut((t - Math.min(signs - 0.35, feed - 0.75)) / 1.6);
        const macro = Math.min(1, (tight - wideShot) / 0.12) * smoothstep(0.35, 1, into) * (1 - smoothstep(feed - 0.75, feed - 0.05, t));
        const zoom = near + (wideShot - near) * out + (tight - wideShot) * into - (tight - wideShot) * back + 0.012 * Math.min(1, t / 2);
        // the left margin stays put on screen, as a page would
        const cx = LEFT + (540 - 76) / zoom;
        // keep the typing line at the same height whatever the zoom
        const cy = 900 + (BASE - 900) * (1 - 1 / zoom);
        const win = windowAt((last?.row ?? 0) + offset);
        return {
          textKey: `${typed.length}`,
          paintText: (ctx) => {
            if (isShown(-2)) [...heading].forEach((ch, i) => ch !== ' ' && glyph(ctx, ch, 0, i, `h${i}`, false, win));
            // the regretted word stays legible under its x's: it is the one that tells the truth
            for (const kind of ['x', 'key'] as const) for (const s of typed) if (s.kind === kind && isShown(s.beat)) glyph(ctx, s.ch, s.row + offset, s.col, `${s.kind}${s.row}:${s.col}`, kind === 'x', win);
          },
          uniforms: {
            uType: [LEFT + (m.col + 0.5) * PITCH, BASE, pageY(m.row) - BASE, kick],
            uBar: [last && last.kind !== 'space' ? smoothstep(0.075, 0.03, since) * smoothstep(-0.02, 0.0, since) : 0, bar ? (angle.get(bar) ?? 0) : 0, travel(bar), travel(prev)],
            uView: [
              cx - 540 + drift(t, D, 1, 5) + kick * 1.2 * noise1(typed.length * 3.1, 1),
              cy - 900 + drift(t, D, 2, 4) - kick * 2.6,
              zoom,
              -0.012 + drift(t, D, 3, 0.0035) + kick * 0.0012 * noise1(typed.length * 1.7, 2),
            ],
            uLamp: [330 + drift(t, D, 4, 8), 700],
            uMacro: macro,
            uWin: win,
          },
        };
      },
    };
  },
};
