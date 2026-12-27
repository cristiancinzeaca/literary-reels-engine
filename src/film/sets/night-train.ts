import { drift, rng, smoothstep } from '../../core/math.ts';
import { STOCK } from '../gl/pipeline.ts';
import { paintWords } from '../type/layout.ts';
import { keyOf, pageAlpha, pages, wordIn } from './common.ts';
import { SAFE, type SetModule } from './types.ts';

/*
 * The window of a night train at the end of dusk. Every layer moves a whole number of times its
 * own length per reel, so the journey closes on itself and never arrives.
 */
const SCENE = /* glsl */ `
uniform vec4 uCam;    // sway x,y, lamp flicker, _
uniform float uTrip;  // 0..1 along the reel
uniform vec4 uHouse[6]; // x (0..1), height, light, layer phase

/* noise that repeats every 'per' units along x */
float pn(vec2 p,float per){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);
  float a=hash(vec2(mod(i.x,per),i.y)),b=hash(vec2(mod(i.x+1.,per),i.y)),c=hash(vec2(mod(i.x,per),i.y+1.)),d=hash(vec2(mod(i.x+1.,per),i.y+1.));return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}
float ridge(float x,float per,float s){return pn(vec2(x,s),per)*.55+pn(vec2(x*2.,s+9.),per*2.)*.28+pn(vec2(x*4.,s+17.),per*4.)*.17;}

vec3 outside(vec2 p){
  const float HZ=1092.;
  float h=(HZ-p.y)/900.;
  /* the last quarter of an hour of light */
  vec3 col=mix(lin(vec3(.93,.52,.28)),lin(vec3(.56,.34,.42)),smoothstep(-.02,.22,h));
  col=mix(col,lin(vec3(.16,.21,.36)),smoothstep(.13,.52,h));col=mix(col,lin(vec3(.045,.065,.14)),smoothstep(.42,1.15,h));
  float cl=fbm(vec2(p.x*.0011+uTrip*.10,p.y*.0052)+vec2(2.,uSeed*.01));
  float cb=smoothstep(.47,.72,cl)*smoothstep(-.02,.10,h)*smoothstep(.75,.28,h);col=mix(col,mix(lin(vec3(.86,.36,.25)),lin(vec3(.20,.17,.27)),smoothstep(.05,.36,h)),cb*.75);
  col*=.62;
  /* first star */
  col+=vec3(.9,.95,1.)*.9*smoothstep(3.2,.3,length(p-vec2(806.,352.)))*(.8+.2*sin(uT*5.));
  /* mountains, hills, trees: each layer nearer, faster, darker */
  float m1=HZ-26.-150.*ridge(p.x*.0032+uTrip*4.,4.*1.,3.)*1.;col=mix(col,lin(vec3(.235,.215,.31))*.62,smoothstep(-2.,2.,p.y-m1));
  float m2=HZ+14.-105.*ridge(p.x*.0056+uTrip*14.,14.,11.);vec3 c2=lin(vec3(.105,.105,.165))*.62;
  float a2=smoothstep(-2.,2.,p.y-m2);col=mix(col,c2,a2);
  /* a house with somebody at home */
  for(int i=0;i<6;i++){float L=2300.;float x=mod(uHouse[i].x*L-uTrip*L*2.+(p.x*0.),L)-300.;float gy=HZ+18.;vec2 q=p-vec2(x,gy-14.*uHouse[i].y);
    float b=min(sdBox(q,vec2(20.,11.)),max(abs(q.x)*.55+q.y+21.,-(q.y+11.)));col=mix(col,vec3(.004,.005,.009),smoothstep(1.5,-1.5,b));
    float wn=smoothstep(1.2,-.8,sdBox(q-vec2(-6.,1.),vec2(3.4,3.6)));col+=vec3(1.,.60,.24)*(wn*1.9+.22*exp(-length(q-vec2(-6.,1.))/15.))*uHouse[i].z;}
  float m3=HZ+62.-88.*ridge(p.x*.0105+uTrip*46.,46.,23.)-34.*pn(vec2(p.x*.042+uTrip*184.,5.),184.);
  float bl3=5.;col=mix(col,lin(vec3(.050,.055,.085))*.6,smoothstep(-bl3,bl3,p.y-m3));
  /* ploughed field running past */
  float gy=p.y-(HZ+70.);if(gy>0.){float dp=1./(gy*.0042+.16);float fx=(p.x-540.)*dp*.0042+uTrip*float(${240});
    float fur=pn(vec2(fx*1.,dp*2.3),240.)*.6+pn(vec2(fx*3.,dp*5.),720.)*.4;vec3 g=mix(lin(vec3(.055,.060,.085)),lin(vec3(.13,.115,.125)),fur)*.5;
    g=mix(g,lin(vec3(.075,.075,.098))*.5,smoothstep(330.,760.,gy));g+=lin(vec3(.62,.36,.33))*.018*smoothstep(260.,0.,gy);col=mix(col,g,smoothstep(0.,26.,gy));}
  /* telegraph poles and the wires that breathe between them */
  float N=9.;float u=p.x/1500.+uTrip*N;float id=floor(u),f=u-id;
  for(int k=0;k<4;k++){float ky=float(k);float sag=4.*f*(1.-f);float y=520.+ky*30.+(118.+ky*5.)*sag+6.*sin(uT*2.+ky);
    float w=1.7;col=mix(col,vec3(.004,.005,.009),smoothstep(w+1.6,w-.6,abs(p.y-y))*.92);}
  float px2=min(f,1.-f)*1500.;float bw=11.;float pole=smoothstep(bw+22.,bw-12.,px2)*step(430.,p.y);col=mix(col,vec3(.003,.004,.007),pole*.96);
  float arm=smoothstep(4.,0.,abs(p.y-528.)-6.)*smoothstep(110.,60.,px2);arm=max(arm,smoothstep(4.,0.,abs(p.y-588.)-5.)*smoothstep(90.,48.,px2));col=mix(col,vec3(.003,.004,.007),arm*.9);
  /* bushes against the rails, only a blur */
  float bu=1560.-150.*pn(vec2(p.x*.0042+uTrip*150.,31.),150.)-70.*pn(vec2(p.x*.013+uTrip*450.,37.),450.);col=mix(col,vec3(.0045,.0055,.009),smoothstep(-46.,46.,p.y-bu));
  return col;}

vec3 scene(vec2 px,inout float mask){
  vec2 p=px+uCam.xy;
  vec3 col=outside(p+uCam.xy*.6);
  /* the compartment comes back in the glass: a lamp, a luggage rack, a seat */
  vec2 g=px-uCam.xy*.4;vec3 warm=vec3(1.,.66,.33)*uCam.z;
  float lamp=smoothstep(64.,40.,length((g-vec2(846.,214.))*vec2(1.,1.75)));
  col+=warm*(lamp*.34+.070*exp(-length((g-vec2(846.,214.))*vec2(1.,1.3))/210.));
  float rack=smoothstep(2.6,.8,abs(fract((g.y-96.)/17.)-.5)*17.)*step(94.,g.y)*step(g.y,150.)*smoothstep(1060.,700.,g.x);col+=warm*rack*.018;
  /* words on double glazing: a second, fainter copy a finger's width away */
  vec3 w=words(px);float gh=soft(px+vec2(-9.,-7.));mask=w.x;
  col*=1.-.30*sat(wide(px)*1.5);
  col+=vec3(1.,.86,.66)*(gh*.085+wide(px)*.07);
  col=mix(col,vec3(1.,.945,.85)*1.12,w.x*.97);
  /* dust and old rain on the pane */
  float dirt=smoothstep(.55,.86,fbm(px*.0068+7.))*.6+smoothstep(.72,.95,vn(px*.12))*.5;col+=vec3(.55,.38,.32)*.012*dirt;
  vec2 cell=px/vec2(74.,92.);vec3 r=hash3(floor(cell)+5.);vec2 d=(fract(cell)-.5-(r.xy-.5)*.6)*vec2(74.,92.);float rad=mix(1.5,5.,r.z*r.z)*step(.62,fract(r.x*5.3+r.y*8.1));
  float dr=smoothstep(rad,rad-1.5,length(d*vec2(1.,.8)))*step(1.,rad);col=mix(col,outside(p+vec2(-d.x,-d.y)*46.)*1.15+vec3(.02),dr*.55*(1.-w.x));
  /* window frame */
  vec2 e=abs(px-uCam.xy*1.4-vec2(540.,842.))-vec2(512.,826.);float fr=length(max(e+74.,0.))-74.+min(max(e.x,e.y)+74.,0.);
  float gasket=smoothstep(-3.,3.,fr),panel=smoothstep(22.,28.,fr);
  vec3 rub=vec3(.004,.0045,.006)+vec3(.05,.055,.075)*smoothstep(5.,0.,abs(fr-4.))*.35;
  vec3 pan=lin(vec3(.20,.155,.12))*(.75+.3*vn(px*vec2(.012,.55)))*(warm*.20*exp(-length(px-vec2(846.,120.))/760.)+vec3(.012,.014,.022)+vec3(.30,.16,.10)*.10*smoothstep(1700.,1660.,px.y)*smoothstep(90.,28.,fr));
  col=mix(col,mix(rub,pan,panel),gasket);mask*=1.-gasket;
  return col;
}`;

export const nightTrain: SetModule = {
  fonts: ['cormorant', 'ibarra'],
  build: ({ reel, tl, seed }) => {
    const box = { x: SAFE.x + 45, y: SAFE.y + 60, w: SAFE.w - 100, h: 690 };
    const blocks = pages(tl, box, { face: { font: 'cormorant', weight: 700 }, min: 92 * reel.textScale, max: 158 * reel.textScale, align: 'left', valign: 'middle', leading: 0.96, maxLines: 4 });
    const D = tl.duration;
    const r = rng(seed + 71);
    const houses = new Float32Array(24);
    for (let i = 0; i < 6; i++) houses.set([(i + r.range(0.1, 0.8)) / 6, r.range(0.4, 1.4), r() < 0.8 ? 1 : 0, r()], i * 4);
    return {
      scene: SCENE,
      stock: { ...STOCK, exposure: 1.22, bloom: 0.55, threshold: 0.7, halation: 0.26, vignette: 0.72, grain: 0.11, aberration: 2, saturation: 1.02, lift: [0.002, 0.003, 0.009] },
      signatureY: 1150,
      press: 0.15,
      frame: (t) => {
        const f = (w: Parameters<typeof wordIn>[1]) => wordIn(tl, w, t, 0.45) * pageAlpha(tl, w.beat, t);
        // joints in the rails, twice per second or so
        const joints = Math.round(D * 1.55);
        const k = (((t / D) * joints) % 1 + 1) % 1;
        const knock = Math.exp(-k * 9) + 0.6 * Math.exp(-Math.max(0, k - 0.18) * 11) * (k > 0.18 ? 1 : 0);
        return {
          textKey: keyOf(blocks, f),
          paintText: (ctx) => paintWords(ctx, blocks, f),
          uniforms: {
            uTrip: t / D,
            uCam: [drift(t, D, 1, 8), drift(t, D, 2, 5) + knock * 3.4, 0.92 + 0.08 * smoothstep(0, 1, 1 - knock * 0.5), 0],
            uHouse: houses,
          },
        };
      },
    };
  },
};
