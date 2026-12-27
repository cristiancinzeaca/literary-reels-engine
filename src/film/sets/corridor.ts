import { clamp, drift, easeInOut, noise1, rng, smoothstep, TAU } from '../../core/math.ts';
import { STOCK } from '../gl/pipeline.ts';
import { paintWords } from '../type/layout.ts';
import { keyOf, pages } from './common.ts';
import { SAFE, type SetModule } from './types.ts';

/*
 * A hallway that repeats every three metres. We walk; the sentence walks backwards at almost our
 * pace, so it is always just out of reach. When its time is over it stops, and we go through it.
 */
const BAY = 3.0;
const FOCAL = 1.12; // half-width of the frame at one metre is 1/FOCAL

const SCENE = /* glsl */ `
uniform float uZ;uniform vec4 uCam;uniform vec4 uCard; // distance, alpha, blur, glow
uniform vec4 uLampA;uniform float uAjar;
const float BAY=3.0;const float HW=1.02;const float TOP=2.62;const float EYE=1.50;

float lampOn(float id){float k=mod(id,uLampA.y);float bad=step(abs(k-uLampA.x),.1);return mix(1.,uLampA.z,bad)*(.86+.28*hash1(k+3.));}

/* light arriving at a point from the three nearest ceiling lamps */
vec3 lampLight(vec3 P,vec3 N,float ao){
  float zw=P.z+uZ;float id=floor(zw/BAY);vec3 s=vec3(0.);
  for(int i=-1;i<=2;i++){float k=id+float(i);vec3 L=vec3(0.,TOP-.16,k*BAY-uZ)-P;float d2=dot(L,L);float nl=max(dot(N,L)*inversesqrt(d2),0.);
    s+=lampOn(k)*(nl*.92+.10*ao)/(d2+.22);}
  return s*vec3(1.,.79,.50);}

vec3 wallTex(vec2 p,float id,float side,out float gloss,inout vec3 emit){
  /* p: along the hall, height; one door per bay */
  gloss=.06;float x=p.x-BAY*.5;float y=p.y;
  float stripe=.5+.5*smoothstep(.0,.22,abs(fract(p.x*7.)-.5)-.18);
  float wear=fbm(vec2(p.x*1.4+id*7.,y*1.4+side*3.));
  vec3 paper=mix(lin(vec3(.47,.50,.37)),lin(vec3(.40,.44,.33)),stripe)*(.72+.45*wear);
  paper=mix(paper,lin(vec3(.36,.30,.21)),smoothstep(.62,.80,fbm(vec2(p.x*.9+id*3.,y*.5+9.)))*.7);
  float wv=vn(vec2(p.x*2.2+id*5.,y*34.))*.5+vn(vec2(p.x*9.,y*90.))*.5;
  vec3 wood=lin(vec3(.345,.215,.135))*(.55+.75*wv);
  float dado=smoothstep(.945,.95,y);vec3 c=mix(wood*(1.-.5*smoothstep(.012,.0,abs(fract(p.x/.375)-.5)*.375-.17+.0)*0.),paper,dado);
  float grooves=smoothstep(.008,.002,abs(fract(p.x/.25+.5)-.5)*.25);c*=1.-.55*grooves*(1.-dado);
  c=mix(c,wood*1.35,smoothstep(.04,.034,abs(y-.965)));gloss=mix(.16,.03,dado);
  /* door */
  float fr=sdBox(vec2(x,y-1.03),vec2(.51,1.08));float dr=sdBox(vec2(x,y-1.0),vec2(.41,1.01));
  if(fr<0.){
    c=wood*1.05*(1.-.5*smoothstep(.02,0.,-fr));gloss=.2;
    if(dr<0.){
      vec3 dw=lin(vec3(.285,.17,.105))*(.55+.7*vn(vec2(x*28.+id*4.,y*1.6)));
      vec2 q=vec2(abs(x)-.19,y<1.02?y-.55:y-1.52);float pn=sdBox(q,y<1.02?vec2(.125,.34):vec2(.125,.36));
      dw*=1.-.60*smoothstep(.014,.0,abs(pn))+.22*smoothstep(.03,.015,abs(pn+.02));
      dw*=1.-.65*smoothstep(-.012,0.,dr);c=dw;gloss=.26;
      float kn=length(vec2(x-.33*side,y-1.0));c=mix(c,vec3(.55,.40,.16),smoothstep(.034,.029,kn));
      /* brass number */
      float nb=length(vec2(x,y-1.74)*vec2(1.,1.25))-.042;c=mix(c,vec3(.42,.31,.13),smoothstep(.004,-.002,nb));
    }
    /* one of them is not quite shut */
    float aj=step(abs(mod(id,uLampA.y)-uLampA.w),.1)*step(0.,side)*uAjar;
    emit+=aj*vec3(1.,.70,.36)*2.6*smoothstep(.030,.004,abs(x+.41))*step(y,2.0);
    emit+=aj*vec3(1.,.70,.36)*1.1*smoothstep(.03,.0,y)*step(dr,0.);
  }
  c*=1.-.55*smoothstep(.10,.0,y)*step(0.,fr);
  return c;}

vec3 hall(vec3 ro,vec3 rd,bool bounce,out float tH){
  vec3 inv=1./rd;float tx=((rd.x>0.?HW:-HW)-ro.x)*inv.x,ty=((rd.y>0.?TOP:0.)-ro.y)*inv.y;
  float t=min(tx,ty);tH=t;vec3 P=ro+rd*t;float zw=P.z+uZ;float id=floor(zw/BAY);float u=zw-id*BAY;
  vec3 N,alb,emit=vec3(0.);float gloss=0.;
  float corner=1.;
  if(tx<ty){N=vec3(-sign(rd.x),0.,0.);alb=wallTex(vec2(u,P.y),id,sign(rd.x),gloss,emit);corner=.55+.45*smoothstep(0.,.30,min(P.y,TOP-P.y));}
  else if(rd.y>0.){N=vec3(0.,-1.,0.);alb=lin(vec3(.56,.53,.46))*(.55+.6*fbm(P.xz*1.2+vec2(0.,zw)));corner=.55+.45*smoothstep(0.,.35,HW-abs(P.x));
    float d=length(vec2(P.x,u<BAY*.5?u:u-BAY))-.17;emit+=vec3(1.,.80,.50)*lampOn(u<BAY*.5?id:id+1.)*smoothstep(.02,-.02,d)*7.;}
  else{N=vec3(0.,1.,0.);
    vec2 g=vec2(P.x/.34,zw/.34);float ck=mod(floor(g.x)+floor(g.y),2.);vec2 f=abs(fract(g)-.5);
    alb=mix(lin(vec3(.13,.115,.10)),lin(vec3(.56,.52,.43)),ck)*(.62+.6*fbm(vec2(P.x,zw)*2.3));alb*=1.-.5*smoothstep(.485,.5,max(f.x,f.y));
    /* a runner nobody has changed since 1974 */
    float rn=smoothstep(.47,.462,abs(P.x));vec3 rc=lin(vec3(.42,.085,.075))*(.7+.4*vn(vec2(P.x*90.,zw*90.)));float bd=smoothstep(.035,.03,abs(abs(P.x)-.395));rc=mix(rc,lin(vec3(.62,.47,.24)),bd*.8);
    alb=mix(alb,rc,rn);gloss=.30*(1.-rn);corner=.50+.50*smoothstep(0.,.35,HW-abs(P.x));}
  vec3 col=alb*lampLight(P,N,corner)*corner*1.05+emit;
  /* specular streak of each lamp */
  if(gloss>.01){float s=0.;for(int i=0;i<=2;i++){float k=floor(zw/BAY)+float(i);vec3 L=normalize(vec3(0.,TOP-.16,k*BAY-uZ)-P);vec3 R=reflect(rd,N);s+=lampOn(k)*pow(max(dot(R,L),0.),bounce?18.:42.);}col+=vec3(1.,.82,.55)*s*gloss*.85*corner;}
  /* the far end is not lit */
  float fg=exp(-pow(max(t-1.5,0.)*.062,1.35));col=mix(vec3(.0030,.0036,.0034),col,fg);
  return col;}

vec3 scene(vec2 px,inout float mask){
  vec2 n=(px-vec2(540.,846.))/540.;n=rot(uCam.w)*n;
  vec3 ro=vec3(uCam.x,EYE+uCam.y,0.);vec3 rd=normalize(vec3(n.x+uCam.z,-n.y,${FOCAL.toFixed(3)}));
  float tH;vec3 col=hall(ro,rd,false,tH);
  /* floor polish */
  if(rd.y<0.&&(ro+rd*tH).y<.01&&abs((ro+rd*tH).x)>.47){float t2;vec3 P=ro+rd*tH;vec3 r2=vec3(rd.x,-rd.y,rd.z);vec2 j=(vn2(vec2(P.x*60.,(P.z+uZ)*22.))-.5)*.05;vec3 c2=hall(P+vec3(0.,.002,0.),normalize(r2+vec3(j,0.)),true,t2);col+=c2*(.07+.45*pow(1.+rd.y,4.));}
  /* breath of dust under each lamp */
  float hz=0.;for(int i=0;i<5;i++){float z=(floor(uZ/BAY)+float(i)+1.)*BAY-uZ;if(z<.25||z/rd.z>tH)continue;vec3 p=ro+rd*(z/rd.z);vec2 d=p.xy-vec2(0.,TOP-.16);hz+=lampOn(floor(uZ/BAY)+float(i)+1.)*(.055*exp(-dot(d,d)*2.1)+.10*exp(-dot(d,d)*16.))*exp(-z*.10);}
  col+=vec3(1.,.80,.50)*hz;
  /* --- the sentence, standing in the air --- */
  float D=uCard.x;
  if(D>.12&&uCard.y>0.){
    float t=D/rd.z;vec3 P=ro+rd*t;
    /* metres on the card to pixels of type: at 3.4 m it is exactly the size it was set */
    vec2 tp=vec2(540.+(P.x)*540.*${FOCAL.toFixed(3)}/3.4,846.-(P.y-EYE)*540.*${FOCAL.toFixed(3)}/3.4);
    float zw=D+uZ;float u=fract(zw/BAY);float near=min(u,1.-u)*BAY;float id=floor(zw/BAY+.5);
    float overhead=lampOn(id)*exp(-near*near*1.9);
    if(inPage(tp)){
      float bl=uCard.z;vec4 q=textureLod(uText,tp/vec2(1080.,1920.),bl*2.2);float cov=q.a*q.g;cov=mix(cov,soft(tp),sat(bl-.6));
      vec3 lit=vec3(1.,.92,.78)*(.56+.80*overhead+uCard.w);
      float a=cov*uCard.y;
      col=mix(col,lit,a);mask=a;
      col+=vec3(1.,.86,.62)*wide(tp)*(.035+.075*overhead)*uCard.y;
    }
    /* its reflection in the polish */
    if(rd.y<0.&&tH*rd.z<D){vec3 F=ro+rd*tH;vec3 r2=vec3(rd.x,-rd.y,rd.z);float t3=(D-F.z)/rd.z;vec3 Q=F+r2*t3;Q.xy+=(vn2(vec2(F.x*50.,(F.z+uZ)*16.))-.5)*vec2(.05,.16);
      vec2 rp=vec2(540.+Q.x*540.*${FOCAL.toFixed(3)}/3.4,846.-(Q.y-EYE)*540.*${FOCAL.toFixed(3)}/3.4);if(inPage(rp)&&abs(F.x)<HW)col+=vec3(1.,.9,.72)*soft(rp)*uCard.y*(.05+.09*overhead)*(abs(F.x)>.47?1.:.28);}
  }
  return col;
}`;

export const corridor: SetModule = {
  fonts: ['ibarra'],
  build: ({ reel, tl, seed }) => {
    const box = { x: SAFE.x + 40, y: SAFE.y + 150, w: SAFE.w - 80, h: 660 };
    const blocks = pages(tl, box, { face: { font: 'ibarra', weight: 600 }, min: 88 * reel.textScale, max: 152 * reel.textScale, align: 'center', valign: 'middle', leading: 1.0, maxLines: 4 });
    const D = tl.duration;
    const r = rng(seed + 23);
    // whole bays per reel, so the hallway closes on itself
    const bays = Math.max(3, Math.round((D * 0.62) / BAY));
    const cycle = bays;
    const zAt = (t: number) => (t / D) * bays * BAY;
    const written = tl.beats.filter((b) => b.text);
    const badLamp = r.int(0, cycle - 1);
    const ajar = r.int(0, cycle - 1);

    return {
      scene: SCENE,
      stock: { ...STOCK, exposure: 1.18, bloom: 0.6, threshold: 0.85, halation: 0.3, vignette: 1.0, grain: 0.115, aberration: 2.6, saturation: 0.86, lift: [0.001, 0.0045, 0.0035], gain: [0.98, 1.02, 0.93] },
      signatureY: 1176,
      press: 0.2,
      frame: (t) => {
        const cur = [...written].reverse().find((b) => t >= b.start - 0.32) ?? written[0]!;
        const last = cur.role === 'close';
        const u = clamp((t - cur.start + 0.32) / Math.max(0.5, cur.until - cur.start + 0.32));
        // it backs away almost as fast as we walk, then stops
        const through = last ? 0 : smoothstep(cur.until - 0.62, cur.until - 0.32, t);
        const hold = last ? 3.75 - 0.55 * easeInOut(u) : 3.62 - 0.42 * u;
        const dist = hold * (1 - easeInOut(through) * 0.93);
        const born = t < 0 ? 0 : smoothstep(cur.start - 0.32, cur.start + 0.25, t);
        const arrive = 1 + (1 - born) * 0.55;
        const alpha = (cur.index === 0 ? smoothstep(-0.05, 0.12, t) : born) * (1 - smoothstep(0.55, 1, through)) * (tl.loop && last ? 1 - smoothstep(D - 0.5, D - 0.15, t) : 1);
        const prog = (w: { beat: number; index: number }) => {
          if (w.beat !== cur.index) return 0;
          const at = tl.beats[w.beat]!.reveal[w.index] ?? cur.start;
          return smoothstep(at - 0.04, at + 0.3, t);
        };
        const step = (t / D) * TAU * Math.round(D / 0.74 / 2);
        const flick = noise1(t * 13, 5) + noise1(t * 31, 6) * 0.7;
        return {
          textKey: keyOf(blocks, prog),
          paintText: (ctx) => paintWords(ctx, blocks, prog),
          uniforms: {
            uZ: zAt(t),
            uCam: [0.05 * Math.sin(step) + drift(t, D, 1, 0.03), 0.022 * Math.abs(Math.cos(step)) + drift(t, D, 2, 0.012), drift(t, D, 3, 0.02), 0.006 * Math.sin(step) + drift(t, D, 4, 0.006)],
            uCard: [dist * arrive, t < 0 ? 0 : alpha, clamp(through * 2.4), 0.1 * Math.exp(-Math.max(0, t - cur.start) * 2)],
            uLampA: [badLamp, cycle, flick > 0.35 ? 0.16 : flick > 0.05 ? 0.7 : 1, ajar],
            uAjar: reel.props.doors === 'ajar' ? 1 : 0,
          },
        };
      },
    };
  },
};
