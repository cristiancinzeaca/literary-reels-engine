import { drift, easeInOut, lerp, smoothstep } from '../../core/math.ts';
import { STOCK } from '../gl/pipeline.ts';
import { paintWords, setStack } from '../type/layout.ts';
import { keyOf } from './common.ts';
import { SAFE, type SetModule } from './types.ts';

/*
 * One wall, two lenses. First the label, line by line with the focus following the eye;
 * then a step back, and the painting it was talking about.
 * World units are the pixels of the label as seen in the first shot.
 */
const LABEL = { x: SAFE.x, w: SAFE.w, y: 262 };

const SCENE = /* glsl */ `
uniform vec4 uCam;     // centre x,y (world), zoom, roll
uniform vec4 uCard;    // x0,y0,x1,y1
uniform vec4 uPic;     // centre x,y, half w,h of the canvas
uniform vec4 uFocus;   // y in focus, depth of the sharp band, blur outside, picture kind
uniform float uSpot;

float noiseBrush(vec2 p,float a,float len){vec2 q=rot(a)*p;return vn(vec2(q.x/len,q.y/(len*.11)))*.6+vn(vec2(q.x/len*2.1+7.,q.y/(len*.05)))*.4;}

/* spotlight on the wall: a soft scallop */
float spot(vec2 p,vec2 c,vec2 r){vec2 d=(p-c)/r;d.y-=.10*d.x*d.x;return exp(-pow(dot(d,d),1.15)*1.3);}

vec3 sitter(vec2 u){
  /* a portrait in which everything has been painted except the face */
  float br=noiseBrush(u*300.,.7+u.y*.4,64.);float br2=noiseBrush(u*300.+40.,-.5+u.x*.9,42.);
  vec3 c=mix(lin(vec3(.17,.13,.095)),lin(vec3(.36,.27,.17)),smoothstep(1.35,.05,length(u-vec2(-.30,-.25)))*(.55+.8*br));
  /* shoulders and coat */
  float sh=length((u-vec2(.02,1.16))*vec2(.92,1.0))-.86+.05*(br2-.5);float body=smoothstep(.016,-.016,sh);
  vec3 coat=mix(lin(vec3(.055,.055,.065)),lin(vec3(.17,.165,.17)),smoothstep(.35,-.7,u.x)*br2*1.2);
  float lapel=smoothstep(.02,.0,abs(abs(u.x-.02)-.05-.30*(u.y-.36)))*step(.36,u.y);coat=mix(coat,lin(vec3(.03,.03,.035)),lapel*.7);
  float shirt=step(.31,u.y)*smoothstep(.02,-.01,abs(u.x-.02)-.29*(u.y-.34)*step(u.y,.92)*(1.-.4*u.y));coat=mix(coat,lin(vec3(.66,.63,.55))*(.6+.5*br),shirt);
  float tie=step(.40,u.y)*smoothstep(.012,-.006,abs(u.x-.02)-.022-.030*(u.y-.4));coat=mix(coat,lin(vec3(.27,.05,.045))*(.7+.6*br2),tie);
  c=mix(c,coat,body);
  /* neck and head */
  float nk=smoothstep(.014,-.014,sdBox(u-vec2(.02,.24),vec2(.105,.15))-.02);vec3 skin=lin(vec3(.60,.43,.31));
  c=mix(c,skin*(.42+.35*br)*(1.-.35*smoothstep(-.02,.14,u.x)),nk);
  vec2 hq=(u-vec2(.02,-.145))/vec2(.252,.335);float hd=length(hq);float head=smoothstep(1.03,.98,hd+.03*(br2-.5));
  vec3 fc=skin*(.62+.55*br)*mix(1.12,.40,smoothstep(-.55,.85,hq.x+.2*hq.y));
  /* where the features should be, the brush only smoothed */
  float sm=smoothstep(.95,.2,length((hq-vec2(-.05,.12))*vec2(1.15,.95)));fc=mix(fc,skin*1.02*mix(1.12,.62,smoothstep(-.6,.8,hq.x))*(.93+.12*noiseBrush(u*300.,1.57,120.)),sm);
  float hair=smoothstep(-.40,-.54,hq.y-.52*hq.x*hq.x+.10*hq.x+.10*(br-.5));fc=mix(fc,lin(vec3(.115,.085,.065))*(.5+1.*br2),hair);
  c=mix(c,fc,head);
  float ear=smoothstep(1.06,.92,length((u-vec2(-.238,-.115))/vec2(.034,.072)));c=mix(c,skin*.72*(.7+.5*br),ear*(1.-head));
  return c*(.86+.28*br2);}

vec3 horizonArt(vec2 u){
  float br=noiseBrush(u*300.,.05,110.),b2=noiseBrush(u*300.+9.,-.12,70.);float h=.16+.012*(br-.5);
  vec3 sky=mix(lin(vec3(.50,.52,.50)),lin(vec3(.80,.70,.52)),smoothstep(-1.1,.16,u.y)*(.7+.5*b2));sky=mix(sky,lin(vec3(.33,.37,.40)),smoothstep(.45,.75,fbm(u*vec2(1.6,3.6)+3.)));
  vec3 sea=mix(lin(vec3(.11,.19,.20)),lin(vec3(.27,.36,.33)),b2*smoothstep(1.,.16,u.y)+.2*br);sea=mix(sea,lin(vec3(.86,.78,.60)),smoothstep(.80,.93,br)*exp(-pow((u.x+.18)/(.10+.35*(u.y-h)),2.))*.9);
  vec3 c=mix(sky,sea,smoothstep(-.004,.004,u.y-h));
  float bt=smoothstep(.012,.0,sdBox(u-vec2(.36,h-.012),vec2(.050,.007)))+smoothstep(.006,.0,sdSeg(u,vec2(.36,h-.02),vec2(.366,h-.10)));return mix(c,vec3(.02),sat(bt));}

vec3 picture(vec2 u){
  if(uFocus.w<.5)return lin(vec3(.105,.098,.090))*(.75+.4*fbm(u*7.))+lin(vec3(.30,.26,.20))*smoothstep(.02,.0,abs(abs(u.x)-.92))*0.; /* bare wall behind an empty frame */
  if(uFocus.w<1.5)return horizonArt(u);
  return sitter(u);}

vec3 scene(vec2 px,inout float mask){
  vec2 w=rot(uCam.w)*(px-vec2(540.,960.))/uCam.z+uCam.xy;
  /* wall: matt oxide green, rolled on */
  float roll=vn(w*vec2(.30,.045))*.5+vn(w*.55)*.5;
  vec3 wall=lin(vec3(.215,.262,.240))*(.90+.13*roll)*(.90+.22*fbm(w*.0014));
  vec2 pc=uPic.xy,ph=uPic.zw;float sP=spot(w,pc+vec2(0.,-ph.y*.10),ph*vec2(1.75,1.62));
  vec2 lc=.5*(uCard.xy+uCard.zw),lh=.5*(uCard.zw-uCard.xy);float sL=spot(w,lc+vec2(-30.,-lh.y*.35),vec2(760.,lh.y*1.55+260.));
  vec3 warm=vec3(1.,.87,.68);
  vec3 L=warm*(sP*1.45*uSpot+sL*1.30)+vec3(.35,.42,.50)*.030;
  vec3 col=wall*L;
  /* --- the painting --- */
  float fw=ph.x*.155;float fd=sdBox(w-pc,ph+fw);
  {
    float sh=sdBox(w-pc-vec2(18.,64.),ph+fw);col*=1.-.72*smoothstep(110.,-60.,sh)*uSpot;
    if(fd<2.){
      vec2 q=abs(w-pc)-ph;float along=q.x>q.y?w.y:w.x;float m=max(q.x,q.y)/fw; /* 0 inside edge, 1 outside */
      /* moulding profile */
      float prof=.55*sin(m*PI)+.28*smoothstep(.10,.18,m)*smoothstep(.34,.24,m)+.18*smoothstep(.72,.80,m)*smoothstep(.95,.87,m);
      float e=.012;float m2=m+e;float p2=.55*sin(m2*PI)+.28*smoothstep(.10,.18,m2)*smoothstep(.34,.24,m2)+.18*smoothstep(.72,.80,m2)*smoothstep(.95,.87,m2);
      float slope=(p2-prof)/e;vec2 nd=q.x>q.y?vec2(sign(w.x-pc.x),0.):vec2(0.,sign(w.y-pc.y));
      float li=.52+.20*dot(nd,vec2(-.25,-.97))*(-slope);li*=.70+.45*vn(vec2(along*.02,m*7.));
      vec3 gold=mix(lin(vec3(.36,.24,.10)),lin(vec3(.86,.66,.33)),sat(li))*(.75+.4*fbm(w*.02));gold=mix(gold,lin(vec3(.20,.09,.06)),smoothstep(.62,.8,vn(w*.045))*.5);
      float mit=smoothstep(2.6,.6,abs(q.x-q.y))*step(0.,min(q.x,q.y));gold*=1.-.55*mit;
      gold+=vec3(1.,.86,.55)*pow(sat(li-.62),2.)*2.2;
      vec3 fcol=gold*warm*(1.35*sP*uSpot+.10*sL+.012);
      if(max(q.x,q.y)<0.){vec2 u=(w-pc)/ph.x;vec3 art=picture(u);
        /* varnish, craquelure, and the shadow of the frame on the canvas */
        float ck=abs(vn(w*.055)-.5)+abs(vn(w*.11+4.)-.5)*.5;art*=1.-.18*smoothstep(.035,.0,ck);
        float ins=min(-q.x,-q.y);art*=mix(.30,1.,smoothstep(0.,26.,min(ins,(w.y-pc.y+ph.y)*.55)));
        fcol=art*warm*(1.55*sP*uSpot+.10*sL+.012);
        fcol+=vec3(.9,.95,1.)*.035*smoothstep(.25,.0,abs((w.x-pc.x)/ph.x+.45*(w.y-pc.y)/ph.y+.55))*uSpot*(uFocus.w<.5?0.:1.);}
      col=mix(col,fcol,smoothstep(1.4/uCam.z,-1.4/uCam.z,fd));
    }
  }
  /* --- the label: thick card, bevelled, a finger away from the wall --- */
  float cd=sdBox(w-lc,lh-6.)-6.;
  col*=1.-.62*smoothstep(46.,-20.,sdBox(w-lc-vec2(12.,26.),lh-6.)-6.);
  if(cd<14.){
    float fib=vn(w*vec2(.7,.22))*.5+vn(w*vec2(.2,.8))*.5;vec3 card=lin(vec3(.925,.915,.885))*(.955+.07*fib);
    vec2 tp=vec2(w.x,w.y);
    /* rack focus: only the line being read is sharp */
    float off=max(abs(w.y-uFocus.x)-uFocus.y,0.);float bl=sat(off/210.)*uFocus.z;
    vec4 t0=texture(uText,tp/vec2(1080.,1920.));float shp=t0.a*t0.g;float s1=soft(tp),s2=wide(tp);
    float cov=bl<.35?mix(shp,s1,bl/.35):mix(s1,s2,(bl-.35)/.65);mask=shp*(1.-step(.30,bl));
    vec3 ink=lin(vec3(.10,.095,.10));
    vec3 cc=mix(card,ink,cov);
    cc*=1.-.18*smoothstep(-5.,0.,cd);
    vec3 face=cc*warm*(sL*1.42+.16*sP*uSpot+.02);
    face+=vec3(1.)*.18*smoothstep(3.,0.,abs(cd+3.))*step(w.y,lc.y)*sL;
    col=mix(col,face,smoothstep(1.3/uCam.z,-1.3/uCam.z,cd));
  }
  /* a visitor's shadow crosses the wall */
  float vx=mix(-900.,2300.,fract(uT/uDur*1.0+.12));float vs=smoothstep(330.,40.,length((w-vec2(vx+uCard.x,uCard.y+900.))*vec2(1.,.34)));col*=1.-.30*vs;
  return col;
}`;

export const museumLabel: SetModule = {
  fonts: ['standard', 'ibarra'],
  build: ({ reel, tl }) => {
    const written = tl.beats.filter((b) => b.text);
    const pad = 56;
    const blocks = setStack(
      written.map((b, i) => ({
        beat: b.index,
        text: b.text,
        face: { font: 'ibarra', weight: 700 },
        scale: b.role === 'hook' ? 1 : b.role === 'close' ? 0.92 : 0.8,
        leading: 1.04,
        before: i === 1 ? 0.62 : b.role === 'close' ? 0.72 : 0.42,
        maxLines: 3,
      })),
      { x: LABEL.x + pad, y: LABEL.y + pad, w: LABEL.w - pad * 2, h: 800 },
      { min: 68 * reel.textScale, max: 126 * reel.textScale, valign: 'top' },
    );
    const end = blocks.at(-1)!.rect;
    const y1 = Math.max(LABEL.y + 560, end.y + end.h + pad * 0.9);
    const card = [LABEL.x, LABEL.y, LABEL.x + LABEL.w, y1] as const;
    // the painting hangs above and to the left of its label, ten times larger
    const pic = { w: 1560, h: 2000 };
    const pcx = LABEL.x + LABEL.w * 0.5 - 250;
    const pcy = LABEL.y - 760 - pic.h;
    const kind = { void: 0, horizon: 1, sitter: 2 }[String(reel.props.painting ?? 'sitter')] ?? 2;
    const D = tl.duration;
    const close = tl.beats.at(-1)!;
    // step back once the last line has been read
    const back = { from: close.end + 0.35, to: Math.min(D - 0.7, close.end + 2.3) };
    const focusY = (t: number) => {
      let y = blocks[0]!.rect.y + blocks[0]!.rect.h / 2;
      for (const b of blocks.slice(1)) {
        const s = tl.beats[b.beat]!.start;
        y = lerp(y, b.rect.y + b.rect.h / 2, easeInOut((t - s + 0.42) / 0.5));
      }
      return y;
    };
    const band = Math.max(...blocks.map((b) => b.rect.h / 2)) + 14;
    const wideZoom = 1080 / ((pic.w * (1 + 0.155)) * 2.32);
    return {
      scene: SCENE,
      stock: { ...STOCK, exposure: 1.02, bloom: 0.32, threshold: 0.95, halation: 0.1, vignette: 0.85, grain: 0.09, aberration: 1.4, saturation: 0.95, lift: [0.002, 0.004, 0.004] },
      signatureY: 1196,
      ink: 'dark',
      press: 0.8,
      frame: (t) => {
        const k = easeInOut((t - back.from) / (back.to - back.from));
        const creep = 1.0 + 0.025 * smoothstep(0, close.end, t);
        const zoom = Math.exp(lerp(Math.log(creep), Math.log(wideZoom), k));
        const fy = focusY(t);
        // the eye goes down the label; the camera follows a little
        const readY = 960 + (fy - (LABEL.y + 300)) * 0.16;
        const wideX = pcx + 130;
        const wideY = pcy + pic.h * 0.36;
        const cx = lerp(540 + drift(t, D, 1, 5), wideX, k);
        const cy = lerp(readY + drift(t, D, 2, 5), wideY, k);
        const prog = (w: { beat: number; index: number }) => {
          const b = tl.beats[w.beat]!;
          return b.index === 0 ? 1 : smoothstep(b.start - 0.5, b.start - 0.05, t);
        };
        return {
          textKey: keyOf(blocks, prog),
          paintText: (ctx) => paintWords(ctx, blocks, prog),
          uniforms: {
            uCam: [cx, cy, zoom, drift(t, D, 3, 0.004) * (1 - k)],
            uCard: card,
            uPic: [pcx, pcy + 0, pic.w, pic.h],
            uFocus: [fy, band, 0.92 * (1 - smoothstep(0, 0.35, k)), kind],
            uSpot: 0.35 + 0.65 * k,
          },
        };
      },
    };
  },
};
