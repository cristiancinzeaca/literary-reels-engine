import { clamp, drift, easeOut, lerp, noise1, rng, smoothstep } from '../../core/math.ts';
import { matchOutAt } from '../../core/templates.ts';
import { STOCK } from '../gl/pipeline.ts';
import { paintWords, setStack } from '../type/layout.ts';
import { SAFE, type SetModule } from './types.ts';

/*
 * One match, one wall. The frame is about 16 cm wide, so the flame is life-size on a phone.
 * All light comes from the flame; when it dies there is nothing left but the voice.
 */
const SCENE = /* glsl */ `
uniform vec4 uWall;    // drift x,y, zoom, brick
uniform vec4 uTip;     // burn front x,y, stick lean, char length
uniform vec4 uFlame;   // height, lean, light, reach
uniform vec4 uGlow;    // flare, ember, smoke, seconds since it went out
uniform float uLive;

float brick(vec2 p,out float mortar){
  vec2 s=vec2(214.,82.);float row=floor(p.y/s.y);p.x+=mod(row,2.)*s.x*.5+hash(vec2(row,3.))*9.;
  vec2 i=vec2(floor(p.x/s.x),row),f=vec2(fract(p.x/s.x)*s.x,fract(p.y/s.y)*s.y);
  float d=-sdBox(f-s*.5,s*.5-5.)-4.*vn(p*.06);mortar=smoothstep(3.5,-2.5,d);return hash(i+11.);}

float relief(vec2 p){
  float h=fbm(p*.0062)*1.5+fbm(p*.026+9.)*.62+vn(p*.115)*.20+vn(p*.31)*.085;
  /* old cracks */
  float c=abs(fbm(p*.0045+vec2(31.,7.))-.5);h-=.36*smoothstep(.010,0.,c)*smoothstep(.52,.68,vn(p*.004+2.));
  if(uWall.w>.5){float m;float b=brick(p,m);h=h*.55+b*.28-m*.9;}
  return h;}

vec3 flame(vec2 px,out float body){
  float H=max(uFlame.x,1.);vec2 q=vec2(px.x-uTip.x,uTip.y+H*.10-px.y)/H;
  float y=q.y;body=0.;if(y<-.12||y>1.25)return vec3(0.);
  float yy=sat(y);
  q.x-=uFlame.y*yy*yy;
  q.x-=(vn1(yy*1.7-uT*2.6)-.5)*.17*yy*yy+(vn1(yy*5.-uT*6.1+40.)-.5)*.045*yy*yy;
  float tip=1.+.10*(vn1(uT*4.3+7.)-.5);y/=tip;yy=sat(y);
  float w=.300*pow(yy+.015,.40)*pow(max(1.-yy,0.),.70);
  float d=abs(q.x)/max(w,1e-3);
  float env=smoothstep(1.04,.80,d)*smoothstep(-.02,.05,y)*step(y,1.);
  float hot=smoothstep(1.,.18,d);
  float lum=smoothstep(.10,.42,y+.10*(1.-d))*mix(1.,.62,smoothstep(.72,1.,yy));
  /* the dark cone of unburnt vapour round the head */
  float cone=smoothstep(.115,.03,length((q-vec2(0.,.115))*vec2(1.15,.62)));
  vec3 c=mix(vec3(1.,.30,.035),vec3(1.,.66,.24),smoothstep(0.,.55,hot));
  c=mix(c,vec3(1.,.80,.44),smoothstep(.45,1.,hot)*smoothstep(.14,.5,yy)*(1.-.55*smoothstep(.70,1.,yy)));
  vec3 f=c*env*lum*mix(1.,.34,cone)*(.9+3.1*hot*hot)*uLive;
  /* blue where it breathes in */
  float bl=smoothstep(1.35,.7,d)*smoothstep(-.10,.0,y)*smoothstep(.34,.05,y);
  f+=vec3(.05,.17,.75)*bl*.6*uLive;
  body=env*lum*.55;
  return f;}

vec3 scene(vec2 px,inout float mask){
  vec2 p=(px-vec2(540.,820.))/uWall.z+vec2(540.,820.)+uWall.xy;
  vec2 L=vec2(uTip.x+uFlame.y*uFlame.x*.35,uTip.y-uFlame.x*.42);
  /* wall */
  float e=1.6;float h0=relief(p);vec2 g=vec2(relief(p+vec2(e,0.))-h0,relief(p+vec2(0.,e))-h0)/e;
  float letter=words(p).x;
  /* paint lies on the high points and skips the hollows */
  float skip=smoothstep(.62,1.02,h0*.62+vn(p*.23)*.26+vn(p*.55)*.16);
  float paint=letter*mix(.74,1.,skip);
  mask=letter;
  float R=uFlame.w;vec3 l=vec3(L-p,R*.62);float dd=dot(l,l);
  float fall=uFlame.z*pow(R*R/(dd+R*R*.34),1.18);
  vec3 ln=normalize(l);vec3 N=normalize(vec3(-g*24.*(1.-.45*paint),1.));
  float dif=max(dot(N,ln),0.);
  vec3 stone=lin(vec3(.43,.375,.325))*(.55+.75*fbm(p*.012+5.))*(.86+.28*vn(p*.4));
  if(uWall.w>.5){float m;float b=brick(p,m);stone=mix(lin(vec3(.45,.27,.20))*(.6+.7*b),lin(vec3(.40,.37,.33)),m)*(.7+.6*fbm(p*.02));}
  /* soot and damp */
  stone*=mix(.42,1.,smoothstep(.28,.62,fbm(p*.0032+vec2(3.,8.))));
  vec3 chalk=lin(vec3(.93,.90,.83))*(.86+.18*vn(p*.8));
  vec3 alb=mix(stone,chalk,paint);
  vec3 fire=mix(vec3(1.,.50,.165),vec3(1.,.80,.58),sat(uGlow.x));
  vec3 col=alb*fire*fall*(dif*1.18+.05);
  /* the match throws its own shadow down the wall */
  float sh=smoothstep(26.,4.,abs(p.x-L.x-(p.y-L.y)*uTip.z*1.35))*smoothstep(L.y+30.,L.y+230.,p.y);col*=1.-.72*sh;
  /* what is left without fire: a breath of blue */
  col+=alb*vec3(.10,.145,.24)*.012*(.4+.6*smoothstep(1500.,300.,length(px-vec2(200.,300.))))*(1.+N.x*.8);

  /* the stick, close to the lens */
  vec2 s=px-uTip.xy;float along=s.y;float xo=s.x-along*uTip.z;
  float grainw=vn(vec2(xo*.5,along*.03));
  if(along>-4.){
    float hw=8.6;float a=smoothstep(hw+1.2,hw-1.2,abs(xo));
    float k=xo/hw;vec3 wood=lin(vec3(.86,.68,.44))*(.7+.45*grainw);
    float burn=smoothstep(34.,-2.,along+14.*(vn1(xo*.25+3.)-.5));wood=mix(wood,vec3(.006,.005,.005),burn);
    float up=exp(-along/210.);vec3 lit=wood*fire*uFlame.z*(2.7*up+.03)*(1.-.55*k*k)+wood*vec3(.10,.145,.24)*.02;
    lit+=vec3(1.,.20,.03)*uGlow.y*smoothstep(22.,2.,abs(along-6.))*(.5+vn(vec2(xo*.4,uT*3.)))*1.6;
    col=mix(col,lit,a);mask*=1.-a;
  }
  /* charred head, curling as it cools */
  float cl=uTip.w;
  if(along<6.&&along>-cl-16.){
    float u=sat(-along/cl);float bend=13.*u*u*sign(uTip.z+.001);float hw=mix(7.4,4.6,u)+3.6*smoothstep(.72,.92,u)*smoothstep(1.12,.95,u);
    float d=abs(s.x+along*0.-bend-along*uTip.z)-hw;float cap=smoothstep(1.06,.97,-along/cl);
    float a=smoothstep(1.3,-1.3,d)*cap;
    vec3 ch=vec3(.010,.008,.007)*(uFlame.z*1.5+.05);
    ch+=vec3(1.,.17,.02)*(uGlow.y*1.3*smoothstep(.25,.85,vn(vec2(s.x*.12+3.,along*.07+uT*1.1)))+uFlame.z*.10*smoothstep(.5,.8,vn(vec2(s.x*.3,along*.2+uT*5.))));
    col=mix(col,ch,a*.94);
  }
  float body;vec3 f=flame(px,body);
  col=col*(1.-body)+f*step(1.,uFlame.x);
  /* phosphorus flare of the first instant */
  if(uGlow.x>0.){float r=length(px-vec2(uTip.x,uTip.y-34.));float an=atan(px.y-uTip.y+34.,px.x-uTip.x);
    float rag=1.+.35*(vn(vec2(an*2.2,uT*19.))-.5);col+=vec3(1.,.86,.66)*uGlow.x*(13.*smoothstep(78.*rag,8.,r)+1.6*exp(-r/150.));}
  /* the air glows around a flame */
  float rr=length((px-L)*vec2(1.,.86));col+=fire*uFlame.z*(.080*exp(-rr/120.)+.020*exp(-rr/420.));
  /* smoke */
  if(uGlow.z>0.&&px.y<uTip.y){
    float up=(uTip.y-uTip.w-px.y);float a=sat(up/900.);float t=uGlow.w;
    float x0=uTip.x+(vn1(up*.0052-t*.85)-.5)*230.*a+(vn1(up*.017-t*1.9+9.)-.5)*70.*a+16.*a;
    float wd=5.+a*88.;float dx=(px.x-x0)/wd;
    float curl=vn(vec2(px.x*.017+vn(px*.006)*3.,up*.0088-t*1.35));
    float th=exp(-dx*dx)*(.35+.9*smoothstep(.35,.75,curl))+.55*exp(-pow(abs(px.x-x0-26.*sin(up*.012-t*2.2)*a)/(3.+15.*a),2.));
    float front=smoothstep(t*560.+30.,t*560.-240.,up);
    col+=vec3(.52,.58,.70)*th*front*uGlow.z*.055*(1.-a*.75)*smoothstep(-4.,30.,up);
  }
  return col;
}`;

export const match: SetModule = {
  fonts: ['ibarra'],
  build: ({ reel, tl, seed }) => {
    const written = tl.beats.filter((b) => b.text);
    const box = { x: SAFE.x + 20, y: SAFE.y + 22, w: SAFE.w - 50, h: 634 };
    const blocks = written.length
      ? setStack(
          written.map((b, i) => ({
            beat: b.index,
            text: b.text,
            face: { font: 'ibarra', weight: b.role === 'body' && written.length > 3 ? 600 : 700 },
            scale: written.length <= 3 ? 1 : b.role === 'body' ? 0.78 : 1,
            leading: 1.0,
            before: i === 1 ? 0.62 : 0.5,
            align: 'left',
            maxLines: 3,
          })),
          box,
          { min: 72 * reel.textScale, max: 146 * reel.textScale, valign: written.length <= 3 ? 'bottom' : 'middle' },
        )
      : [];
    const out = matchOutAt(tl);
    const r = rng(seed + 31);
    const sparks = Array.from({ length: 90 }, () => ({ t0: Math.pow(r(), 1.6) * 0.2, a: r.range(-Math.PI * 0.95, Math.PI * 0.25), v: r.range(260, 1500), life: r.range(0.12, 0.5), s: r.range(2.2, 5.2) }));
    const at = (t: number) => {
      // struck from lower left; it arrives fast and settles
      const k = easeOut(clamp(t / 0.3), 3);
      return [lerp(470, 800, k), lerp(1400, 1120, k)] as const;
    };

    return {
      scene: SCENE,
      stock: { ...STOCK, exposure: 1.25, bloom: 0.62, threshold: 1.1, halation: 0.34, vignette: 0.55, grain: 0.1, aberration: 1.2, saturation: 0.96, lift: [0.0015, 0.003, 0.008] },
      signatureY: 968,
      signatureX: SAFE.x + 325,
      subtitleY: SAFE.bottom - 6,
      // the match burns on the right; the voice in the dark is read on the left
      subtitleBox: { x: SAFE.x + 5, w: 640 },
      press: 0.5,
      frame: (time) => {
        // before the loop point the film is already in the dark of the ending
        const t = time < 0 ? time + tl.duration : time;
        const ending = time < 0;
        const [bx, by] = at(ending ? 5 : t);
        const life = clamp((t - 0.3) / Math.max(1, out - 0.3));
        const burnt = smoothstep(0, 1, life) * 0.4 + life * 0.6;
        const D = tl.duration;
        const hand = [drift(t, D, 5, 9) + 2.4 * noise1(t * 2.1, 8), drift(t, D, 6, 7) + 2 * noise1(t * 2.4, 9)] as const;
        const tip = [bx + hand[0] + burnt * 3, by + 34 + burnt * 58 + hand[1]] as const;
        const lit = t > 0.045 && t < out + 0.13;
        const dying = smoothstep(out - 0.12, out + 0.11, t);
        const grow = t < 0.045 ? 0 : smoothstep(0.05, 0.34, t) * (1 + 0.42 * Math.exp(-Math.pow((t - 0.42) / 0.2, 2)));
        const flick = 1 + 0.07 * noise1(t * 7.3, 1) + 0.045 * noise1(t * 17.1, 2);
        // a held breath makes it tremble just before the end
        const nervous = smoothstep(out - 1.6, out - 0.3, t);
        const breath = 1 - nervous * 0.16 * (0.5 + 0.5 * noise1(t * 11, 4));
        const height = lit ? 206 * grow * lerp(1, 0.84, life) * breath * (1 - 0.5 * dying) * (1 + 0.05 * noise1(t * 5, 3)) : 0;
        const flare = t < 0.04 ? 0 : 1.05 * smoothstep(0.03, 0.1, t) * Math.exp(-Math.max(0, t - 0.12) * 7.5);
        const light = lit ? clamp(grow, 0, 1.25) * flick * breath * (1 - dying) * lerp(1, 0.8, life) + flare * 1.6 : 0;
        const since = Math.max(0, t - out);

        const data: number[] = [];
        if (!ending) {
          for (const s of sparks) {
            const u = t - s.t0;
            if (u < 0 || u > s.life) continue;
            const [ox, oy] = at(s.t0);
            const dr = (1 - Math.exp(-u * 4.2)) / 4.2;
            const x = ox + Math.cos(s.a) * s.v * dr;
            const y = oy + Math.sin(s.a) * s.v * dr + 620 * u * u;
            const e = Math.pow(1 - u / s.life, 1.5) * 7;
            data.push(x, y, s.s * 3.2, -1, e, e * 0.62, e * 0.24, 1);
          }
        }
        const appear = (w: { beat: number; index: number }) => {
          if (ending) return 0;
          const b = tl.beats[w.beat]!;
          const at0 = b.index === 0 ? 0.12 + w.index * 0.09 : (b.reveal[w.index] ?? b.start);
          return smoothstep(at0, at0 + (b.index === 0 ? 0.28 : 0.42), t);
        };
        const p = blocks.flatMap((b) => b.words.map((w) => appear(w).toFixed(2))).join();
        return {
          textKey: p,
          paintText: (ctx) => paintWords(ctx, blocks, appear),
          sprites: data.length ? new Float32Array(data) : undefined,
          uniforms: {
            uWall: [drift(t, D, 1, 7), drift(t, D, 2, 6), 1 + 0.045 * (t / D), reel.props.wall === 'brick' ? 1 : 0],
            uTip: [tip[0], tip[1], -0.075 + drift(t, D, 7, 0.01), 58 + 34 * burnt],
            uFlame: [height, 0.1 * noise1(t * 1.3, 6) + 0.85 * smoothstep(out - 0.1, out + 0.08, t), light * 1.05, lerp(690, 520, life) * lerp(1, 1.12, flare)],
            uLive: 1 - smoothstep(out - 0.02, out + 0.12, t),
            uGlow: [flare, since > 0 ? Math.exp(-since * 0.95) : 0, since > 0 ? smoothstep(0, 0.35, since) * (1 - smoothstep(D - out - 0.7, D - out - 0.05, since)) : 0, since],
          },
        };
      },
    };
  },
};
