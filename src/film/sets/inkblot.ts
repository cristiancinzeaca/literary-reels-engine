import { drift, easeInOut, rng, smoothstep } from '../../core/math.ts';
import { STOCK } from '../gl/pipeline.ts';
import { applyFace, paintWords } from '../type/layout.ts';
import { keyOf, pages } from './common.ts';
import type { SetModule } from './types.ts';

/*
 * A psychologist's card on a dark desk. Ink was dropped in the fold and pressed; every answer
 * folds the card again, and what opens is a different blot.
 */
const CARD = { x: 540, y: 806, w: 452, h: 560 }; // centre and half-size

const SCENE = /* glsl */ `
uniform vec4 uFold;   // angle 0..PI/2, blot seed, how wet the ink still is, breathing phase
uniform vec4 uCam;    // drift x,y, zoom, roll
uniform float uRed;   // share of red ink
const vec2 CC=vec2(540.,806.);const vec2 CH=vec2(452.,560.);

/* symmetric by construction: only |x| ever reaches the noise */
float blot(vec2 p,float seed,float b,out float body){
  p.x=abs(p.x);vec2 o=vec2(seed*13.7,seed*7.3);
  vec2 q=p*.0056;
  vec2 w=vec2(fbm(q*1.25+o+b*.05),fbm(q*1.25+o+vec2(5.2,1.3)-b*.04))-.5;
  float n=fbm(q*1.05+w*2.5+o*1.7);
  float fine=fbm(p*.021+w*3.+o);
  float spine=.11*exp(-p.x/70.);
  vec2 e=(p-vec2(96.,0.))/vec2(292.,268.);float fall=dot(e,e);
  float f=n*.86+fine*.17+spine-.385-.30*fall*fall-.06*fall;
  /* thrown droplets */
  vec2 g=p/64.;vec2 id=floor(g);vec3 h=hash3(id+seed*17.);float d=length(fract(g)-.2-.6*h.xy);float dr=(.028+.085*h.z*h.z)-d;
  if(fract(h.x*9.1+h.y*4.7)>.80&&fall<1.9&&p.y<196.)f=max(f,dr*1.3);
  body=n;return f;}

vec3 paperAt(vec2 p,inout float mask){
  /* p: card coordinates, centre 0 */
  float fib=vn(p*vec2(.62,.19))*.5+vn(p*vec2(.14,.71)+9.)*.5;float cl=fbm(p*.0052+3.);
  vec3 c=lin(vec3(.905,.900,.880))*(.90+.13*cl)*(.965+.07*fib);
  float body;vec2 bp=p-vec2(0.,-176.);
  float f=blot(bp,uFold.y,uFold.w,body);
  /* ink: feathered edge, dark rim where it dried last, paler washes inside */
  float feather=(vn(bp*.33)-.5)*.018+(vn(bp*.9)-.5)*.010;
  float a=smoothstep(-.004,.016,f+feather);
  float rim=smoothstep(.0,.020,f+feather)*smoothstep(.062,.020,f);
  float wash=smoothstep(.04,.24,f)*.75+.35*fbm(bp*.013+uFold.y);
  float dens=sat(.62+.55*wash+.35*rim);
  float halo=smoothstep(-.030,.0,f+feather*2.5)*(1.-a)*.16;
  vec3 ink=mix(lin(vec3(.33,.34,.40)),lin(vec3(.055,.055,.075)),dens);
  float rs=smoothstep(.56,.66,fbm(vec2(abs(bp.x),bp.y)*.0088+uFold.y*3.1+20.))*uRed;ink=mix(ink,mix(lin(vec3(.74,.22,.16)),lin(vec3(.46,.045,.040)),dens),rs);
  c=mix(c,ink,a);c*=1.-halo;
  /* print */
  vec2 tp=p+CC;vec4 t=texture(uText,tp/vec2(1080.,1920.));float cov=t.a*t.g;
  float dry=.86+.14*vn(tp*.8);c=mix(c,lin(vec3(.105,.10,.115)),cov*dry);mask=t.a*t.g*step(t.b,.5);
  /* the crease */
  c*=1.-.15*smoothstep(3.2,0.,abs(p.x))+.05*smoothstep(12.,3.,abs(p.x));
  /* glancing light picks up wet ink */
  float gl=pow(sat(1.-abs(f-.09)*7.),4.)*a*uFold.z;c+=vec3(.75,.82,.9)*gl*.10*vn(bp*.05+uT*.3);
  return c;}

vec3 lampAt(vec2 p){vec2 d=(p-vec2(330.,420.))/vec2(900.,1050.);float r=dot(d,d);return vec3(1.,.90,.76)*(1.28*exp(-r*1.05)+.07)+vec3(.20,.32,.42)*.10*smoothstep(200.,1200.,p.x);}

vec3 scene(vec2 px,inout float mask){
  vec2 c=vec2(540.,900.);vec2 p=rot(uCam.w)*(px-c)/uCam.z+c+uCam.xy;
  /* desk: green baize, badly lit */
  vec3 desk=lin(vec3(.115,.185,.165))*(.62+.55*fbm(p*.012)+.25*vn(p*.9))*(.9+.2*vn(p*vec2(.9,.12)));
  vec3 L=lampAt(p);vec3 col=desk*L;
  vec2 q=p-CC;float ph=uFold.x;float cp=max(cos(ph),.001),sp=sin(ph);
  /* the doctor's pencil */
  {vec2 a=vec2(196.,1622.),b2=vec2(806.,1520.);vec2 ba=normalize(b2-a),pa=p-a;float u=dot(pa,ba),v=dot(pa,vec2(-ba.y,ba.x));float len=length(b2-a);
    float w=13.*smoothstep(len+58.,len,u)*step(-6.,u);float sh=smoothstep(30.,-6.,abs(v-13.)-13.)*smoothstep(-30.,10.,u)*smoothstep(len+70.,len,u);col*=1.-.55*sh;
    float al=smoothstep(1.4,-1.4,abs(v)-w)*step(.4,w);float fc=floor((v/13.)*1.5+.5);vec3 pc=u<len?lin(vec3(.70,.47,.10))*(.55+.35*(fc<-.5?1.5:fc>.5?.45:1.)):(u<len+38.?lin(vec3(.80,.62,.42)):vec3(.02));
    pc=mix(pc,lin(vec3(.62,.60,.58))*(.6+.5*fract(u*.12)),step(u,38.));pc=mix(pc,lin(vec3(.72,.36,.34)),step(u,16.));
    col=mix(col,pc*L*.95,al*.98);}
  /* two leaves hinged at the centre, lifting towards us */
  float X=abs(q.x);const float F=1750.;
  float wx=X*F/max(cp*F+0.,1.);          /* first guess without perspective */
  for(int i=0;i<3;i++){float z=wx*sp;wx=X*(F-z)/(F*cp);}
  float z=wx*sp;float k=(F-z)/F;vec2 cp2=vec2(sign(q.x)*wx,q.y*k);
  float sd=sdBox(cp2,CH-14.)-14.;
  /* shadow under the card grows as it lifts */
  vec2 so=q-vec2(20.+90.*sp,26.+60.*sp);float shd=sdBox(vec2(so.x/max(cp,.12),so.y),CH-14.)-14.;
  col*=1.-.80*smoothstep(26.+130.*sp,-22.-60.*sp,shd);
  if(sd<2.){
    float m=0.;vec3 paper=paperAt(cp2,m);
    float tilt=q.x>0.?-sp:sp; /* the left leaf turns to the lamp, the right one away */
    float shade=(1.+tilt*.42)*mix(1.,.62,sp*sp);shade*=1.-.45*sp*exp(-wx/90.);
    float a=smoothstep(1.4,-1.4,sd);
    vec3 cc=paper*L*shade;cc*=1.-.25*smoothstep(-9.,0.,sd);
    col=mix(col,cc,a);mask=m*a*step(sp,.25);
  }
  return col;
}`;

export const inkblot: SetModule = {
  fonts: ['ibarra', 'standard'],
  build: ({ reel, tl, seed }) => {
    const box = { x: CARD.x - CARD.w + 62, y: 880, w: CARD.w * 2 - 124, h: 326 };
    const blocks = pages(tl, box, { face: { font: 'ibarra', weight: 700 }, min: 74 * reel.textScale, max: 122 * reel.textScale, align: 'left', valign: 'middle', leading: 1.02, maxLines: 2 });
    const plate = String(reel.props.plate ?? 'Lámina IV');
    const r = rng(seed + 41);
    const written = tl.beats.filter((b) => b.text);
    const seeds = written.map(() => r.range(1, 60));
    const reds = written.map((_, i) => (i > 0 && r() < 0.4 ? 1 : i === written.length - 1 ? 0.8 : 0));
    const D = tl.duration;
    // the card shuts and opens between beats; when looping, also into the first one
    const folds = written.slice(1).map((b, i) => ({ at: b.start - 0.36, to: i + 1 }));
    // (the last fold finishes opening just after the first frame, so the hook is never missing)
    if (tl.loop) folds.push({ at: D - 0.3, to: written.length });
    const state = (t: number) => {
      let page = 0;
      let angle = 0;
      if (tl.loop && t < 0.1) angle = (1 - easeInOut((t + 0.3) / 0.36)) * (Math.PI / 2);
      for (const f of folds) {
        if (t >= f.at) page = f.to % written.length;
        if (t > f.at - 0.27 && t < f.at) angle = easeInOut((t - f.at + 0.27) / 0.27) * (Math.PI / 2);
        else if (t >= f.at && t < f.at + 0.36) angle = (1 - easeInOut((t - f.at) / 0.36)) * (Math.PI / 2);
      }
      return { page, angle };
    };
    return {
      scene: SCENE,
      stock: { ...STOCK, exposure: 1.05, bloom: 0.28, threshold: 1.0, halation: 0.08, vignette: 1.0, grain: 0.095, aberration: 1.2, saturation: 0.95, lift: [0.002, 0.004, 0.005] },
      signatureY: 1204,
      signatureInk: 'dark',
      ink: 'dark',
      press: 1.2,
      frame: (time) => {
        const clock = time < 0 ? time + D : time;
        const s = state(clock);
        const cur = written[s.page]!;
        // once the last fold has opened we are already living in the next round
        const t = cur.index === 0 && clock > D / 2 ? clock - D : clock;
        const signing = tl.signature ? smoothstep(tl.signature.in - 0.3, tl.signature.in + 0.5, t) : 0;
        const prog = (w: { beat: number; index: number }) => {
          if (w.beat !== cur.index) return 0;
          const at = cur.index === 0 ? -0.12 + w.index * 0.09 : (cur.reveal[w.index] ?? cur.start);
          return smoothstep(at - 0.03, at + 0.22, t);
        };
        const lift = -30 * signing;
        return {
          textKey: `${s.page}|${keyOf(blocks, prog)}|${lift.toFixed(1)}`,
          paintText: (ctx) => {
            ctx.save();
            ctx.translate(0, lift);
            paintWords(ctx, blocks, prog);
            ctx.restore();
            // plate label, flagged so QA does not count it as copy
            applyFace(ctx, { font: 'standard', italic: true }, 34);
            ctx.fillStyle = 'rgb(255,235,255)';
            ctx.fillText(plate, CARD.x - CARD.w + 40, CARD.y - CARD.h + 62);
          },
          uniforms: {
            uFold: [s.angle, seeds[s.page]!, 0.35 + 0.65 * Math.exp(-Math.max(0, t - cur.start) * 0.5), t * 0.9],
            uRed: reds[s.page]!,
            uCam: [drift(t, D, 1, 6), drift(t, D, 2, 6), 1.0 + 0.016 * (1 - Math.cos((t / D) * Math.PI * 2)), -0.011 + drift(t, D, 3, 0.004)],
          },
        };
      },
    };
  },
};
