import { drift, noise1, rng, smoothstep, TAU } from '../../core/math.ts';
import { STOCK } from '../gl/pipeline.ts';
import { paintWords } from '../type/layout.ts';
import { keyOf, pages } from './common.ts';
import { SAFE, type SetModule } from './types.ts';

/* A pane of glass with breath on it. The finger removes fog; water does the rest. */
const NB = 30;

const NIGHT = /* glsl */ `
uniform vec4 uBok[${NB}];uniform vec4 uBokC[${NB}];uniform vec3 uSky;
vec3 scene(vec2 px,inout float mask){
  float y=px.y/1920.;
  vec3 c=uSky*(.030+.10*smoothstep(.25,.85,y))*(.7+.5*fbm3(px*.0021+vec2(uT*.01,0.)));
  /* rooflines, far out of focus */
  float roof=1010.+150.*vn1(px.x*.0052+uSeed)+70.*vn1(px.x*.013+4.);c*=mix(1.,.38,smoothstep(roof-70.,roof+70.,px.y));
  for(int i=0;i<${NB};i++){
    vec4 b=uBok[i];float d=length((px-b.xy)*vec2(1.,.985))/b.z;if(d>1.12)continue;
    float disc=smoothstep(1.06,.93,d)*(.62+.38*smoothstep(.35,.98,d))*(.93+.14*vn(px*.05+float(i)*9.));
    c+=uBokC[i].rgb*disc*b.w;}
  return c;}`;

const SCENE = /* glsl */ `
uniform vec3 uSky;uniform vec4 uCarL; // x of a passing headlight, strength, _, _
uniform vec2 uCam;
vec3 veil(vec2 p){vec3 s=vec3(0.);float a=hash3(p*.5).x*TAU;for(int i=0;i<9;i++){float r=26.+13.*float(i);float an=a+float(i)*2.399;s+=preAt(clamp(p+vec2(cos(an),sin(an))*r,vec2(2.),vec2(1078.,1918.)));}return s/9.;}
vec3 scene(vec2 px,inout float mask){
  vec2 p=px;vec2 gp=px+uCam; /* the glass is nearer than the city */
  vec3 w=words(gp);float s=soft(gp);
  vec4 ax=texture(uAux,gp/vec2(1080.,1920.));
  /* a fingertip leaves a ragged, slightly wet edge */
  float rag=(vn(gp*.16)-.5)*.34+(vn(gp*.47)-.5)*.18;
  float wipe=smoothstep(.40,.60,w.x*.86+s*.30+rag*.55*smoothstep(0.,.35,s));
  mask=wipe;
  float trail=smoothstep(.35,.62,ax.r+rag*.25);
  float clear=max(wipe,trail);
  /* condensation: thinner in the middle, beading everywhere */
  float dens=.93-.20*smoothstep(.35,.75,fbm(gp*.0024+vec2(3.,uSeed*.01)))-.05*vn(gp*.02);
  dens*=smoothstep(-60.,260.,gp.y*.6+120.);
  float bead=vn(gp*.36)*.6+vn(gp*.93+11.)*.4;
  float fog=dens*(1.-clear);
  /* water standing on the glass bends what is behind it */
  float h0=ax.g;vec2 e=vec2(3.,0.);
  vec2 n=vec2(texture(uAux,(gp+e.xy)/vec2(1080.,1920.)).g-h0,texture(uAux,(gp+e.yx)/vec2(1080.,1920.)).g-h0)*3.2;
  n+=(vn2(gp*.030)-.5)*.10*clear;
  /* rain beads on the far side */
  vec2 cell=gp/vec2(58.,66.);vec2 id=floor(cell);vec3 r=hash3(id+3.);vec2 c=(fract(cell)-.5-(r.xy-.5)*.62)*vec2(58.,66.);
  float rad=mix(2.,8.5,r.z*r.z)*step(.42,fract(r.x*7.7+r.y*3.));float d=length(c*vec2(1.,.86));
  float drop=smoothstep(rad,rad-1.6,d)*step(1.,rad);
  vec2 bend=drop*c/max(rad,1.)*-1.;
  vec2 q=clamp(gp+n*170.+bend*130.,vec2(1.),vec2(1079.,1919.));
  vec3 sharp=preAt(q)*mix(1.,1.25,drop)+drop*vec3(.06,.065,.075)*smoothstep(.2,-.9,bend.y);
  vec3 v=veil(gp);
  vec3 room=vec3(.060,.047,.036); /* the lamp behind us lights the fog */
  vec3 mist=v*(.78+.5*bead)+(uSky*.052+room)*(.74+.52*bead)*(1.12-.35*smoothstep(200.,1500.,gp.y));
  mist+=vec3(1.,.92,.76)*uCarL.y*exp(-pow((gp.x-uCarL.x)/330.,2.))*(.055+.07*bead)*smoothstep(1500.,500.,gp.y);
  vec3 col=mix(sharp*mix(.92,.42,wipe),mist,fog);
  /* bright lip where water gathers along the stroke */
  float lip=smoothstep(.10,.42,s)*(1.-smoothstep(.42,.80,s))*(1.-wipe);col+=mist*lip*.34;
  /* hanging drops */
  float g=smoothstep(.30,.85,h0);vec3 dr=preAt(clamp(gp-n*420.,vec2(1.),vec2(1079.,1919.)))*1.3+.035;dr+=vec3(1.)*smoothstep(.10,.22,-n.y-n.x*.5)*.45;
  col=mix(col,dr,g*.85);
  /* window frame and sill, out of focus */
  float fr=max(smoothstep(30.,2.,px.x+uCam.x*2.),smoothstep(1050.,1078.,px.x+uCam.x*2.));fr=max(fr,smoothstep(1630.,1652.,px.y+uCam.y*2.));
  vec3 wood=lin(vec3(.21,.145,.10))*(.5+.6*vn(vec2(px.x*.004,px.y*.05)))*(.18+.45*smoothstep(1640.,1700.,px.y)*smoothstep(1920.,1690.,px.y));
  col=mix(col,wood+v*.05,fr*.97);mask*=1.-fr;
  /* the coffee that fogged the window */
  {
    vec2 c=(px+uCam*2.2-vec2(806.,1562.));float hh=c.y/86.;float hw=78.-10.*smoothstep(-1.,1.2,hh)*step(-1.,hh)-22.*smoothstep(.55,1.05,hh);
    float body=smoothstep(3.,-3.,abs(c.x)-hw)*smoothstep(-90.,-84.,c.y)*smoothstep(92.,86.,c.y);
    float ring=abs(length((c-vec2(82.,-6.))*vec2(1.,.86))-32.)-8.;float hd=smoothstep(3.,-3.,ring)*step(60.,c.x);
    float rim=length(vec2(c.x,(c.y+86.)*4.4))-78.;float mouth=smoothstep(3.,-3.,rim);
    float k=c.x/78.;vec3 lit=vec3(.42,.33,.25)*(.10+.62*exp(-pow((k+.45)/.42,2.)))+v*.16*smoothstep(.2,1.,abs(k));
    float a=max(body,max(hd,mouth));vec3 cc=lit*(1.-.35*hh);cc=mix(cc,vec3(.035,.02,.012)+v*.12,mouth*smoothstep(3.,-6.,rim+9.));
    col=mix(col,cc,a);
    float up=-(c.y+92.);if(up>0.){float u=sat(up/720.);float x0=(vn1(up*.0062-uT*.55)-.5)*150.*u+(vn1(up*.02-uT*1.1+5.)-.5)*34.;
      float st=exp(-pow((c.x-x0)/(24.+110.*u),2.))*(.25+.9*smoothstep(.38,.8,vn(vec2(c.x*.017+vn(c*.008)*2.,up*.0078-uT*.72))))*smoothstep(0.,60.,up)*(1.-smoothstep(.55,1.,u));
      col+=(vec3(.30,.25,.20)*.22+v*.10)*st;}
  }
  return col;
}`;

const CITY: Record<string, { sky: [number, number, number]; lights: [number, number, number][] }> = {
  amber: { sky: [0.55, 0.62, 0.95], lights: [[1, 0.52, 0.16], [1, 0.62, 0.28], [1, 0.8, 0.55], [1, 0.16, 0.07], [0.55, 0.75, 1], [0.2, 0.9, 0.6]] },
  blue: { sky: [0.35, 0.6, 1], lights: [[0.45, 0.72, 1], [0.7, 0.86, 1], [0.35, 0.5, 1], [1, 0.6, 0.3], [1, 0.2, 0.15]] },
  green: { sky: [0.4, 0.8, 0.75], lights: [[0.3, 0.95, 0.65], [0.75, 1, 0.8], [1, 0.75, 0.35], [1, 0.25, 0.12], [0.5, 0.85, 1]] },
};

export const foggedWindow: SetModule = {
  fonts: ['ibarra', 'cormorant'],
  build: ({ reel, tl, seed }) => {
    const box = { x: SAFE.x + 30, y: SAFE.y + 40, w: SAFE.w - 60, h: 800 };
    const blocks = pages(tl, box, { face: { font: 'ibarra', weight: 700, italic: true }, min: 96 * reel.textScale, max: 184 * reel.textScale, align: 'left', valign: 'middle', leading: 0.98, maxLines: 4 });
    const city = CITY[String(reel.props.city ?? 'amber')] ?? CITY.amber!;
    const r = rng(seed + 3);
    const D = tl.duration;
    const lights = Array.from({ length: NB }, (_, i) => {
      const low = i % 3 !== 0;
      const col = r.pick(city.lights);
      return { x: r.range(-60, 1140), y: low ? r.range(900, 1560) : r.range(120, 900), rad: low ? r.range(58, 128) : r.range(34, 74), e: (low ? r.range(0.35, 1.2) : r.range(0.05, 0.16)) * 0.5, col, car: i % 9 === 4 ? r.pick([-1, 1]) : 0, ph: r() * TAU };
    });
    // where the letters will run
    const runs = blocks.flatMap((b) => {
      const done = Math.max(...(tl.beats[b.beat]!.reveal.length ? tl.beats[b.beat]!.reveal : [tl.beats[b.beat]!.start]));
      const lastLine = b.words.filter((w) => w.line >= b.lines - 2);
      return lastLine.flatMap((w) => Array.from({ length: Math.max(1, Math.round(w.w / 230)) }, () => ({ beat: b.beat, x: w.x + w.w * r.range(0.12, 0.9), y: w.y + r.range(-6, 5), t0: done + r.range(0.35, 1.9), len: r.range(110, 420), v: r.range(0.35, 0.8), w: r.range(5, 8.5), s: r.int(1, 999) })));
    });
    const alive = (beat: number, t: number) => {
      const b = tl.beats[beat]!;
      if (t < b.start - 0.1) return 0;
      return beat === tl.beats.length - 1 ? 1 : 1 - smoothstep(b.until - 0.55, b.until - 0.12, t);
    };
    const wipe = (beat: number, index: number, t: number) => {
      const b = tl.beats[beat]!;
      const at = b.reveal[index] ?? b.start;
      const next = b.reveal[index + 1] ?? at + 0.4;
      return smoothstep(at - 0.05, Math.max(at + 0.2, Math.min(next + 0.12, at + 0.5)), t);
    };

    return {
      scene: SCENE,
      pre: { source: NIGHT, scale: 0.5 },
      stock: { ...STOCK, exposure: 1.3, bloom: 0.5, threshold: 0.6, halation: 0.26, vignette: 0.9, grain: 0.09, aberration: 1.6, saturation: 1.18, lift: [0.002, 0.004, 0.009] },
      signatureY: 1190,
      signatureInk: 'dark',
      ink: 'dark',
      press: 0.9,
      auxSize: [720, 1280],
      frame: (t) => {
        const bok = new Float32Array(NB * 4);
        const bokC = new Float32Array(NB * 4);
        lights.forEach((l, i) => {
          const travel = l.car ? ((((l.x + 200 + l.car * (t / D) * 1480 * (1 + (i % 2))) % 1480) + 1480) % 1480) - 200 : l.x + drift(t, D, 2, 4);
          const y = l.car ? 1330 + (i % 4) * 34 : l.y + drift(t, D, 3, 3);
          bok.set([travel, y, l.rad, l.e * (0.93 + 0.07 * Math.sin(t * 2.3 + l.ph)) * (l.car ? 1.5 : 1)], i * 4);
          const c = l.car ? (l.car > 0 ? [1, 0.14, 0.07] : [1, 0.9, 0.7]) : l.col;
          bokC.set([c[0]!, c[1]!, c[2]!, 1], i * 4);
        });
        const prog = (w: { beat: number; index: number }) => (alive(w.beat, t) > 0.02 ? wipe(w.beat, w.index, t) : 0);
        const a = blocks.map((b) => alive(b.beat, t));
        const car = ((t / D) * 1.0 + 0.62) % 1;
        return {
          textKey: keyOf(blocks, (w) => prog(w)) + a.map((x) => x.toFixed(2)).join(),
          paintText: (ctx) => {
            blocks.forEach((b, i) => {
              if (a[i]! <= 0.02) return;
              // fog creeps back over the old words
              ctx.globalAlpha = a[i]!;
              paintWords(ctx, [b], prog, { wipe: true });
              ctx.globalAlpha = 1;
            });
          },
          auxKey: t.toFixed(3),
          paintAux: (ctx) => {
            ctx.lineCap = 'round';
            for (const d of runs) {
              const k = t - d.t0;
              const al = alive(d.beat, t);
              if (k <= 0 || al <= 0.02) continue;
              // stick and slip
              const l = d.len * (1 - Math.exp(-k * d.v)) * (0.86 + 0.14 * noise1(k * 2.4, d.s));
              const path = (u: number) => d.x + 3.4 * noise1((u * l) / 46, d.s) + 1.5 * noise1((u * l) / 13, d.s + 1);
              ctx.globalAlpha = al;
              ctx.strokeStyle = 'rgb(255,46,0)';
              ctx.lineWidth = d.w * 1.7;
              ctx.beginPath();
              ctx.moveTo(d.x, d.y);
              for (let j = 1; j <= 14; j++) ctx.lineTo(path(j / 14), d.y + (l * j) / 14);
              ctx.stroke();
              const hx = path(1);
              const hy = d.y + l;
              const rr = d.w * 1.75;
              const g = ctx.createRadialGradient(hx, hy + rr * 0.2, 0, hx, hy, rr * 1.15);
              g.addColorStop(0, 'rgba(255,255,0,1)');
              g.addColorStop(0.7, 'rgba(255,190,0,1)');
              g.addColorStop(1, 'rgba(255,40,0,0)');
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.ellipse(hx, hy, rr, rr * 1.25, 0, 0, TAU);
              ctx.fill();
            }
            ctx.globalAlpha = 1;
          },
          uniforms: { uBok: bok, uBokC: bokC, uSky: city.sky, uCarL: [-400 + car * 1900, 0.9 * Math.sin(Math.PI * car), 0, 0], uCam: [drift(t, D, 1, 6), drift(t, D, 5, 5)] },
        };
      },
    };
  },
};
