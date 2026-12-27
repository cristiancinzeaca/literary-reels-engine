import { drift, easeInOut, lerp, rng, smoothstep, TAU } from '../../core/math.ts';
import { WOBBLE, wobbleAt } from '../../core/templates.ts';
import { STOCK } from '../gl/pipeline.ts';
import { paintWords, setStack } from '../type/layout.ts';
import { SAFE, type SetModule } from './types.ts';

/*
 * A room in metres: back wall z=0, floor y=0, window high on the left wall.
 * The sun is a direction; the patch it throws on the wall is computed, not painted, so when the
 * sun climbs the patch really slides down the wall, line by line, as it does in any south room.
 */
const PX = 432; // wall pixels per metre as seen by the camera at rest
const WIN = { x: -2.3, y: 3.08, z: 1.5, hz: 0.72, hy: 0.8 };
const CAM_Z = 5.15;
const wallY = (py: number) => 1.5 + (960 - py) / PX;

const SCENE = /* glsl */ `
uniform vec3 uCam;uniform vec3 uCR;uniform vec3 uCU;uniform vec3 uCF;
uniform vec3 uL;        // direction sunlight travels
uniform vec3 uSun;      // colour * intensity
uniform float uWob;     // chair tilt, radians
uniform float uChair;
uniform vec3 uDado;
uniform float uWind;
uniform vec4 uGhost;    // pale rectangle where a picture used to hang
#define TANH .24272
#define WX -2.3
#define WY 3.08
#define WZ 1.5
#define HZ .72
#define HY .80

/* sunlight that reaches P through the window; q<.5 = cheap version for the air */
float sunAt(vec3 P,float q){
  float s=(P.x-WX)/uL.x;if(s<=0.)return 0.;
  vec3 W=P-uL*s;vec2 w=vec2(W.z-WZ,W.y-WY);
  float pen=.004*s+.003;
  vec2 e=vec2(HZ,HY)-abs(w);
  if(e.x<-pen||e.y<-pen)return 0.;
  float m=smoothstep(-pen,pen,e.x)*smoothstep(-pen,pen,e.y);
  m*=smoothstep(-pen,pen,abs(w.x)-.017)*smoothstep(-pen,pen,abs(abs(w.y)-HY*.34)-.013);
  if(q>.5){
    /* a tree outside: leaves too far away to be sharp */
    vec2 lw=w+vec2(uWind*.05,uWind*.03);
    float lf=fbm3(lw*3.4+vec2(3.1,8.7))*.74+vn(lw*10.+uWind*.5)*.26;
    float edge=.86-.62*smoothstep(-.15,.85,w.y*.8-w.x*.62);
    m*=.30+.70*smoothstep(edge+.03,edge-.05-.05*s,lf);
    /* hand-blown glass is never flat */
    m*=.80+.34*vn(vec2(w.x*7.+vn(w*3.)*2.,w.y*2.3));
  }
  return m;
}

const float CA=-.74; // chair turned towards the window
vec3 toChair(vec3 p){
  p-=vec3(.06,0.,.60);
  p.xz=rot(CA)*p.xz;
  /* rock around the diagonal of two feet */
  vec3 a=normalize(vec3(-1.,0.,-.9));float c=cos(uWob),s=sin(uWob);
  return p*c+cross(a,p)*s+a*dot(a,p)*(1.-c);
}
vec3 dirChair(vec3 d){d.xz=rot(CA)*d.xz;vec3 a=normalize(vec3(-1.,0.,-.9));float c=cos(uWob),s=sin(uWob);return d*c+cross(a,d)*s+a*dot(a,d)*(1.-c);}

const int NC=11;
void rod(int i,out vec3 a,out vec3 b,out float r){
  r=.0165;
  if(i==0){a=vec3(-.195,0.,.18);b=vec3(-.195,.465,.18);}
  else if(i==1){a=vec3(.195,0.,.18);b=vec3(.195,.465,.18);}
  else if(i==2){a=vec3(-.18,0.,-.175);b=vec3(-.172,.96,-.235);}
  else if(i==3){a=vec3(.18,0.,-.175);b=vec3(.172,.96,-.235);}
  else if(i==4){a=vec3(-.195,.16,.18);b=vec3(.195,.16,.18);r=.0095;}
  else if(i==5){a=vec3(-.195,.28,.18);b=vec3(.195,.28,.18);r=.0095;}
  else if(i==6){a=vec3(-.195,.12,.18);b=vec3(-.18,.12,-.18);r=.0095;}
  else if(i==7){a=vec3(.195,.12,.18);b=vec3(.18,.12,-.18);r=.0095;}
  else if(i==8){a=vec3(-.195,.24,.18);b=vec3(-.18,.24,-.18);r=.0095;}
  else if(i==9){a=vec3(.195,.24,.18);b=vec3(.18,.24,-.18);r=.0095;}
  else {a=vec3(-.18,.2,-.187);b=vec3(.18,.2,-.187);r=.0095;}
}
void slat(int i,out vec3 c,out vec3 h){
  float y=i==0?.60:i==1?.725:.86;c=vec3(0.,y,-.175-.0625*y+.004);h=vec3(.172,i==2?.034:.027,.007);
}
float iCap(vec3 ro,vec3 rd,vec3 pa,vec3 pb,float r){
  vec3 ba=pb-pa,oa=ro-pa;float baba=dot(ba,ba),bard=dot(ba,rd),baoa=dot(ba,oa),rdoa=dot(rd,oa),oaoa=dot(oa,oa);
  float a=baba-bard*bard,b=baba*rdoa-baoa*bard,c=baba*oaoa-baoa*baoa-r*r*baba,h=b*b-a*c;
  if(h>=0.){float t=(-b-sqrt(h))/a;float y=baoa+t*bard;if(y>0.&&y<baba)return t;
    vec3 oc=y<=0.?oa:ro-pb;b=dot(rd,oc);c=dot(oc,oc)-r*r;h=b*b-c;if(h>0.)return -b-sqrt(h);}
  return -1.;}
vec2 iBox(vec3 ro,vec3 rd,vec3 h,out vec3 n){
  vec3 m=1./rd,k=abs(m)*h,q=-m*ro;vec3 t1=q-k,t2=q+k;float tn=max(max(t1.x,t1.y),t1.z),tf=min(min(t2.x,t2.y),t2.z);
  n=vec3(0.);if(tn>tf||tf<0.)return vec2(-1.);n=-sign(rd)*step(t1.yzx,t1.xyz)*step(t1.zxy,t1.xyz);return vec2(tn,tf);}
/* soft occlusion of a ray by a rod: closest approach against penumbra */
float occ(vec3 ro,vec3 rd,vec3 a,vec3 b,float r){
  vec3 ba=b-a,oa=ro-a;float oad=dot(oa,rd),dba=dot(rd,ba),baba=dot(ba,ba),oaba=dot(oa,ba);
  vec2 th=vec2(-oad*baba+dba*oaba,oaba-oad*dba)/(baba-dba*dba);
  th.y=sat(th.y);th.x=dot(a+ba*th.y-ro,rd);
  if(th.x<.03)return 1.;
  float d=length(a+ba*th.y-ro-rd*th.x);float w=.0042*th.x+.002;return smoothstep(-w,w,d-r);}
float chairShadow(vec3 P){
  if(uChair<.5)return 1.;
  vec3 ro=toChair(P),rd=dirChair(-uL);vec3 n;
  vec2 bb=iBox(ro-vec3(0.,.48,-.03),rd,vec3(.26,.53,.27),n);if(bb.y<0.)return 1.;
  float s=1.;vec3 a,b;float r;
  for(int i=0;i<NC;i++){rod(i,a,b,r);s*=occ(ro,rd,a,b,r);}
  for(int i=0;i<3;i++){vec3 c,h;slat(i,c,h);s*=occ(ro,rd,c-vec3(h.x,h.y*.45,0.),c+vec3(h.x,-h.y*.45,0.),h.y*.6)*occ(ro,rd,c-vec3(h.x,-h.y*.45,0.),c+vec3(h.x,h.y*.45,0.),h.y*.6);}
  /* seat */
  float ts=(.462-ro.y)/rd.y;if(ts>.03){vec3 q=ro+rd*ts;float w=.0042*ts+.003;s*=1.-smoothstep(w,-w,sdBox(q.xz-vec2(0.,0.),vec2(.2,.185)));}
  return s;}

vec3 skyLight(vec3 P){return vec3(.30,.40,.56)*(.026+.085*exp(-length(P-vec3(WX,WY-.6,WZ))*.62));}

vec3 wallColor(vec3 P,out float bump){
  vec2 p=P.xy;
  float big=fbm(p*1.3+4.),fine=fbm(p*17.),grit=vn(p*140.);
  bump=(fbm(p*9.+vec2(.05,.02))-fbm(p*9.))*2.1+(vn(p*70.+vec2(.5,.2))-vn(p*70.))*.35;
  vec3 lime=lin(vec3(.835,.795,.715))*(.80+.30*big)*(.95+.10*fine)*(.97+.06*grit);
  /* patches where the limewash has come off */
  float peel=smoothstep(.655,.69,fbm(p*2.1+vec2(7.3,1.9))+.05*fine);
  lime=mix(lime,lin(vec3(.70,.60,.50))*(.85+.3*fine),peel*.55);
  /* where a picture hung for forty years */
  vec2 g=abs(p-uGhost.xy)-uGhost.zw;float gd=max(g.x,g.y);
  lime*=1.+.075*smoothstep(.012,-.012,gd)-.10*smoothstep(.028,0.,abs(gd-.008))*(.5+.5*fine);
  float d=P.y-.985;
  vec3 dado=uDado*(.72+.42*big)*(.94+.12*fine);dado=mix(dado,lin(vec3(.62,.55,.46)),smoothstep(.66,.72,fbm(p*3.7+2.)+.06*fine)*.35);
  vec3 c=mix(dado,lime,smoothstep(-.003,.003,d+.004*(vn(vec2(p.x*9.,1.))-.5)));
  c=mix(c,lin(vec3(.27,.19,.14)),smoothstep(.0125,.0095,abs(d+.012)));
  /* skirting */
  c=mix(c,lin(vec3(.30,.215,.155))*(.8+.4*vn(vec2(p.x*2.,p.y*60.))),smoothstep(.102,.099,P.y));
  return c;}

vec3 shadeWall(vec3 P,float q,inout float mask){
  float bump;vec3 alb=wallColor(P,bump);
  vec2 tp=vec2(540.+P.x*432.,960.-(P.y-1.5)*432.);
  if(q>.5&&inPage(tp)){
    vec3 w=words(tp);
    float worn=smoothstep(.70,.80,fbm(tp*.05+3.)*.6+vn(tp*.42)*.4);
    float ink=w.x*(1.-.35*worn);
    mask=max(mask,w.x);
    alb=mix(alb,lin(vec3(.075,.05,.045)),ink);
  }
  float sun=sunAt(P,1.);if(sun>.002)sun*=q>.5?chairShadow(P+vec3(0.,0.,.002)):1.;
  float cosN=max(-uL.z,0.);
  vec3 e=uSun*sun*cosN*max(1.+bump*.9,0.);
  float ao=1.-.55*exp(-P.y*7.);ao*=1.-.35*smoothstep(.9,2.3,abs(P.x));
  vec3 amb=skyLight(P)*(1.+bump*.5)*ao;
  /* light bounced around the room by the bright patch */
  amb+=uSun*vec3(1.,.86,.68)*.05*ao*(.5+.5*exp(-dot(P.xy-vec2(.0,1.2),P.xy-vec2(.0,1.2))*.35));
  return alb*(e+amb);}

vec3 floorColor(vec2 p){
  /* hydraulic tiles, 20 cm */
  vec2 t=p/.2;vec2 i=floor(t),f=fract(t)-.5;
  float r=abs(f.x)+abs(f.y);
  vec3 a=lin(vec3(.60,.52,.43)),b=lin(vec3(.36,.24,.20)),c=lin(vec3(.27,.33,.34));
  float e=.018;
  vec3 k=mix(c,a,smoothstep(.5-e,.5+e,r));
  k=mix(b,k,smoothstep(.24-e,.24+e,r));
  k=mix(a,k,smoothstep(.10-e,.10+e,length(f)));
  float grout=smoothstep(.49,.478,max(abs(f.x),abs(f.y)));
  k*=mix(.45,1.,grout)*(.78+.34*hash(i))*(.8+.4*fbm(p*6.));
  return k*.8;}

vec4 chairAt(vec3 ro,vec3 rd,float tHit){
  vec3 co=toChair(ro),cd=dirChair(rd);vec3 nb;vec2 bb=iBox(co-vec3(0.,.48,-.03),cd,vec3(.26,.53,.27),nb);
  if(bb.y<=0.)return vec4(0.);
      float best=1e5;vec3 N=vec3(0.);int id=-1;vec3 a,b;float r;
      for(int i=0;i<NC;i++){rod(i,a,b,r);float t=iCap(co,cd,a,b,r);if(t>0.&&t<best){best=t;vec3 p=co+cd*t,pa=p-a,ba=b-a;N=normalize(pa-ba*sat(dot(pa,ba)/dot(ba,ba)));id=i;}}
      for(int i=0;i<3;i++){vec3 c,h,nn;slat(i,c,h);vec2 t=iBox(co-c,cd,h,nn);if(t.x>0.&&t.x<best){best=t.x;N=nn;id=20+i;}}
      {vec3 nn;vec2 t=iBox(co-vec3(0.,.462,0.),cd,vec3(.2,.017,.185),nn);if(t.x>0.&&t.x<best){best=t.x;N=nn;id=30;}}
      if(id<0||best>tHit+.02)return vec4(0.);
      {
        vec3 q=co+cd*best;vec3 P=ro+rd*best;
        vec3 alb;
        if(id==30){ /* woven rush seat: four triangles that meet in the middle */
          vec2 u=q.xz/vec2(.2,.185);bool sx=abs(u.x)>abs(u.y);float k=sx?q.z:q.x;
          float strand=.5+.5*sin(k*620.+vn(q.xz*40.)*3.);alb=lin(vec3(.80,.64,.37))*(.45+.55*strand)*(.75+.4*fbm3(q.xz*22.));
          alb*=.55+.45*smoothstep(0.,.05,abs(abs(u.x)-abs(u.y)));
        }else{alb=lin(vec3(.42,.265,.155))*(.62+.6*fbm3(vec2(q.x*30.+q.z*30.,q.y*7.)));}
        vec3 L=dirChair(-uL);float nl=max(dot(N,L),0.);
        float sun=sunAt(P,1.)*(nl>0.?chairShadow(P-uL*.012):0.);
        vec3 H=normalize(L-cd);float sp=pow(max(dot(N,H),0.),48.)*.22;
        vec3 amb=skyLight(P)*(.75+.5*max(dot(N,normalize(vec3(-.8,.45,.2))),0.))+uSun*vec3(1.,.84,.66)*(.03+.06*max(-dot(N,cd),0.));
        amb*=.45+.55*smoothstep(0.,.5,q.y);
        return vec4(alb*(uSun*sun*nl+amb)+uSun*sun*sp,1.);
      }
}

vec3 scene(vec2 px,inout float mask){
  vec2 n=vec2(px.x-540.,960.-px.y)/540.;
  vec3 ro=uCam,rd=normalize(uCF+n.x*TANH*uCR+n.y*TANH*uCU);
  float tw=-ro.z/rd.z;vec3 P=ro+rd*tw;vec3 col;float tHit=tw;
  if(P.y>0.){col=shadeWall(P,1.,mask);}
  else{
    float tf=-ro.y/rd.y;P=ro+rd*tf;tHit=tf;
    vec3 alb=floorColor(P.xz);
    float sun=sunAt(P,1.);if(sun>.002)sun*=chairShadow(P+vec3(0.,.002,0.));
    float ao=1.-.5*exp(-P.z*5.);
    /* contact shadow of the chair */
    if(uChair>.5){vec3 q=toChair(P);float b=smoothstep(.34,.02,sdBox(q.xz,vec2(.16,.15)));ao*=1.-.42*b;
      for(int i=0;i<4;i++){vec3 a,bb;float r;rod(i,a,bb,r);ao*=1.-.55*exp(-max(length(q.xz-a.xz)-r,0.)*45.);}}
    col=alb*(uSun*sun*max(-uL.y,0.)+skyLight(P)*1.2*ao+uSun*vec3(1.,.84,.66)*.07*ao);
    /* waxed floor: the wall comes back, dimmer and softer */
    vec3 rr=vec3(rd.x,-rd.y,rd.z);vec2 jit=(vn2(P.xz*vec2(38.,16.))-.5)*vec2(.035,.12);
    float t2=-P.z/rr.z;vec3 Q=P+rr*t2;Q.xy+=jit*(.35+P.z*.4);float dm=0.;
    float fr=.045+.55*pow(1.-max(-rd.y,0.),5.);
    if(Q.y>0.&&Q.y<4.4)col+=shadeWall(vec3(Q.xy,0.),0.,dm)*fr*(.6+.4*fbm3(P.xz*4.));
  }
  if(uChair>.5){
    /* four samples per pixel, only where the chair is */
    vec4 acc=vec4(0.);float e=.25*1080./uRes.x;
    for(int i=0;i<4;i++){vec2 o=vec2(i==0||i==3?-e:e,i<2?-e:e)*(i==1||i==2?vec2(1.,.5):vec2(.5,1.));vec2 m=vec2(px.x+o.x-540.,960.-px.y-o.y)/540.;acc+=chairAt(ro,normalize(uCF+m.x*TANH*uCR+m.y*TANH*uCU),tHit);}
    col=mix(col,acc.rgb/max(acc.a,1e-3),acc.a*.25);mask*=1.-acc.a*.25;
  }
  /* the air: sunlight scattered by dust between the lens and the wall */
  float jn=hash3(px+floor(uT*30.)*17.).x;float acc=0.;const int NS=12;
  float t0=1.4,dt=(tHit-t0)/float(NS);
  for(int i=0;i<NS;i++){vec3 p=ro+rd*(t0+dt*(float(i)+jn));acc+=sunAt(p,0.)*(.7+.6*vn(p.xy*2.3+vec2(uWind*.4,p.z*2.)));}
  if(uMask<.5)col+=uSun*acc*dt*.015;
  return col;
}`;

const hex = (h: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{6})$/i.exec(h);
  const n = parseInt(m?.[1] ?? '5d7a72', 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.pow(v / 255, 2.2)) as [number, number, number];
};

export const sunlitRoom: SetModule = {
  fonts: ['ibarra'],
  build: ({ reel, tl, seed }) => {
    const written = tl.beats.filter((b) => b.text);
    // the camera comes closer as the day passes: the margin has to survive it
    const box = { x: SAFE.x + 44, y: SAFE.y + 26, w: SAFE.w - 88, h: 778 };
    const blocks = setStack(
      written.map((b, i) => ({
        beat: b.index,
        text: b.text,
        face: { font: 'ibarra', weight: 700 },
        scale: b.role === 'hook' ? 1 : b.role === 'close' ? 0.98 : 0.8,
        leading: 1.02,
        before: i === 1 ? 0.62 : b.role === 'close' ? 0.56 : 0.38,
        maxLines: 3,
      })),
      box,
      { min: 60 * reel.textScale, max: 124 * reel.textScale, valign: 'top' },
    );
    const bottom = blocks.at(-1)!.rect.y + blocks.at(-1)!.rect.h;
    const left = Math.min(...blocks.map((b) => b.rect.x));
    const right = Math.max(...blocks.map((b) => b.rect.x + b.rect.w));
    const ghost = [((left + right) / 2 - 540) / PX, wallY((box.y + bottom) / 2 + 6), (right - left) / 2 / PX + 0.105, (bottom - box.y) / 2 / PX + 0.115];

    // where the patch must be, and when: it reaches each line as the line is spoken
    const keys = [
      { t: -0.6, y: wallY(blocks[0]!.rect.y + blocks[0]!.rect.h / 2) + 0.06 },
      ...blocks.map((b) => ({ t: tl.beats[b.beat]!.start + 0.1, y: wallY(b.rect.y + b.rect.h / 2) - (b.beat === 0 ? 0.02 : 0.05) })),
      { t: tl.beats.at(-1)!.end + 0.4, y: wallY(bottom) - 0.12 },
      { t: tl.duration + 0.4, y: 0.62 },
    ];
    const patchY = (t: number): number => {
      let i = 0;
      while (i < keys.length - 2 && t > keys[i + 1]!.t) i++;
      const a = keys[i]!;
      const b = keys[i + 1]!;
      const u = (t - a.t) / (b.t - a.t || 1);
      return lerp(a.y, b.y, u <= 0 ? 0 : u >= 1 ? 1 : 0.55 * easeInOut(u) + 0.45 * u);
    };
    const chair = String(reel.props.chair ?? 'empty');
    const wobbleT = wobbleAt(tl);
    const dado = hex(String(reel.props.dado ?? '#5d7a72'));

    const r = rng(seed + 11);
    const motes = Array.from({ length: 150 }, () => ({
      x: r.range(-1.9, 1.1), y: r.range(0.2, 3.5), z: r.range(0.25, 3.7),
      vx: r.range(-0.018, 0.026), vy: r.range(-0.022, 0.012), ph: r() * TAU, sz: Math.pow(r(), 2.4),
    }));

    return {
      scene: SCENE,
      stock: { ...STOCK, exposure: 1.12, bloom: 0.42, threshold: 0.95, halation: 0.12, vignette: 0.8, grain: 0.085, aberration: 1.1, lift: [0.004, 0.006, 0.012], gain: [1.02, 1, 0.95] },
      ink: 'dark',
      press: 1.1,
      signatureInk: 'dark',
      signatureX: 318,
      signatureY: Math.min(SAFE.bottom - 118, Math.max(bottom + 72, 1080)),
      frame: (t) => {
        const day = Math.min(1, Math.max(0, t / tl.duration));
        const push = easeInOut(day) * 0.34;
        const cam = [0.06 + drift(t, tl.duration, 1, 0.022), 1.5 + drift(t, tl.duration, 2, 0.016), CAM_Z - push] as const;
        const look = [drift(t, tl.duration, 3, 0.01) + 0.02, 1.5 - 0.05 * day, 0] as const;
        const f = norm([look[0] - cam[0], look[1] - cam[1], look[2] - cam[2]]);
        const right3 = norm(cross(f, [Math.sin(drift(t, tl.duration, 4, 0.004)), 1, 0]));
        const up3 = cross(right3, f);

        const target = [0.05, patchY(t), 0] as const;
        const L = norm([target[0] - WIN.x, target[1] - WIN.y, target[2] - WIN.z]);
        // dawn is pink and weak, then the day hardens; a cloud passes at the very end
        const warm = smoothstep(0, 0.55, day);
        const cloud = 1 - 0.42 * smoothstep(tl.duration - 1.7, tl.duration - 0.2, t);
        const power = lerp(2.5, 3.5, smoothstep(0, 0.4, day)) * smoothstep(-0.5, 0.28, t) * cloud;
        const sun = [power, power * lerp(0.60, 0.80, warm), power * lerp(0.31, 0.55, warm)] as const;

        let wob = 0;
        if (chair === 'wobble') {
          const k = t - wobbleT;
          if (k > 0) wob = WOBBLE.angle * Math.exp(-k * WOBBLE.decay) * Math.abs(Math.sin(k * WOBBLE.rate));
        }
        const wind = Math.sin((t / tl.duration) * TAU * 3) * 0.7 + Math.sin((t / tl.duration) * TAU * 5 + 1.3) * 0.4;

        const data: number[] = [];
        for (const m of motes) {
          const x = m.x + m.vx * t + 0.03 * Math.sin(t * 0.5 + m.ph);
          const y = m.y + m.vy * t + 0.03 * Math.sin(t * 0.37 + m.ph * 2);
          const z = m.z + 0.03 * Math.cos(t * 0.43 + m.ph);
          const s = (x - WIN.x) / L[0];
          const wy = y - L[1] * s - WIN.y;
          const wz = z - L[2] * s - WIN.z;
          const inside = smoothstep(0.03, -0.03, Math.abs(wy) - WIN.hy) * smoothstep(0.03, -0.03, Math.abs(wz) - WIN.hz);
          if (inside < 0.02) continue;
          const d = [x - cam[0], y - cam[1], z - cam[2]] as const;
          const depth = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
          if (depth < 0.4) continue;
          const sx = 540 + ((d[0] * right3[0] + d[1] * right3[1] + d[2] * right3[2]) / depth / 0.24272) * 540;
          const sy = 960 - ((d[0] * up3[0] + d[1] * up3[1] + d[2] * up3[2]) / depth / 0.24272) * 540;
          const blur = Math.abs(1 / depth - 1 / 4.4) * 62;
          const rad = 1.9 + m.sz * 2.6 + blur;
          const tw = 0.55 + 0.45 * Math.sin(t * 1.7 + m.ph * 3);
          const e = (inside * tw * 1.9) / (1 + blur * blur * 0.22);
          data.push(sx, sy, rad, blur > 3 ? 0.25 : 0.9, (e * sun[0]) / power, (e * sun[1] * 0.96) / power, (e * sun[2] * 1.1) / power, 1);
        }
        const key = blocks.map((b) => smoothstep(tl.beats[b.beat]!.start - 0.45, tl.beats[b.beat]!.start + 0.3, t).toFixed(2)).join();
        return {
          textKey: key,
          paintText: (ctx) => paintWords(ctx, blocks, (w) => (w.beat === 0 ? 1 : smoothstep(tl.beats[w.beat]!.start - 0.45, tl.beats[w.beat]!.start + 0.3, t))),
          sprites: new Float32Array(data),
          uniforms: {
            uCam: cam, uCR: right3, uCU: up3, uCF: f, uL: L, uSun: sun, uWob: wob,
            uChair: chair === 'none' ? 0 : 1, uDado: dado, uWind: wind, uGhost: ghost,
          },
        };
      },
    };
  },
};

type V3 = readonly [number, number, number];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
