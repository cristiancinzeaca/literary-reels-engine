import { drift, easeInOut, rng, smoothstep } from '../../core/math.ts';
import { STOCK } from '../gl/pipeline.ts';
import { paintWords, setStack } from '../type/layout.ts';
import { keyOf } from './common.ts';
import { SAFE, type SetModule } from './types.ts';

/*
 * The big advertising sign on top of a city block, seen from the building opposite.
 * Dead letters are there from the start, dark against the haze; the current reaches them line by line.
 */
const COLS = 6;
const ROWS = 5;

const SCENE = /* glsl */ `
uniform vec3 uNeon;uniform vec4 uCam;uniform vec4 uBox;   // sign bounds x0,y0,x1,y1
uniform vec4 uRows[6];       // baseline y, x0, x1, power of each line
uniform vec4 uLit[${(COLS * ROWS) / 2}];  // two windows per vec4: (level, hue) (level, hue)
uniform float uPower;

vec2 win(int i){vec4 v=uLit[i/2];return (i%2==0)?v.xy:v.zw;}

vec3 scene(vec2 px,inout float mask){
  vec2 c=vec2(540.,960.);vec2 b=(px-c)/uCam.z+c;
  vec2 ps=b+uCam.xy;                       /* the sign */
  vec2 pb=b+uCam.xy*.86;                   /* the building under it */
  vec2 pc=b+uCam.xy*.30;                   /* the city, far away */
  /* sky full of other people's light */
  float cl=fbm(pc*.0017+vec2(uT*.012,0.))*.65+fbm(pc*.0043+vec2(uT*.02,4.))*.35;
  float h=sat(pc.y/1500.);
  vec3 col=mix(vec3(.0050,.0062,.0130),vec3(.050,.030,.028),pow(h,1.6))*(.45+1.25*cl);
  /* far skyline */
  float sk=1196.-150.*hash1(floor(pc.x/74.)+2.)*step(.35,hash1(floor(pc.x/74.)+31.));float far=smoothstep(-1.5,1.5,pc.y-sk);
  vec3 fc=vec3(.012,.011,.016);vec2 fw=vec2(fract(pc.x/14.8),fract(pc.y/19.));float fo=step(.80,hash(floor(vec2(pc.x/14.8,pc.y/19.))+90.));
  fc+=vec3(1.,.66,.34)*fo*step(.25,fw.x)*step(fw.x,.7)*step(.3,fw.y)*step(fw.y,.72)*.055;col=mix(col,fc,far);
  /* glow of the sign on the haze */
  float sg=wide(ps);vec3 glow=vec3(0.);
  float d=length(max(abs(ps-vec2(.5*(uBox.x+uBox.z),.5*(uBox.y+uBox.w)))-.5*vec2(uBox.z-uBox.x,uBox.w-uBox.y),0.));
  col+=uNeon*uPower*.020*exp(-d/260.)*(.45+1.1*cl);

  /* steel frame behind the letters */
  float st=0.;float inx=smoothstep(uBox.x-46.,uBox.x-42.,ps.x)*smoothstep(uBox.z+46.,uBox.z+42.,ps.x);
  float iny=smoothstep(uBox.y-52.,uBox.y-48.,ps.y)*step(ps.y,1236.)*mix(1.,.45,smoothstep(uBox.w+30.,uBox.w+90.,ps.y));
  float m1=abs(fract((ps.x-uBox.x+42.)/124.+.5)-.5)*124.;st=max(st,smoothstep(3.8,2.2,m1)*inx*iny);
  float near=1e4;for(int i=0;i<6;i++){if(uRows[i].x<1.)continue;near=min(near,min(abs(ps.y-uRows[i].x-15.),abs(ps.y-uRows[i].x+96.)));}
  st=max(st,smoothstep(3.6,2.,near)*inx);
  /* bracing */
  vec2 cell=vec2((ps.x-uBox.x+42.)/124.,(ps.y-uBox.y+50.)/150.);vec2 f=fract(cell);float dg=abs(mod(floor(cell.x)+floor(cell.y),2.)<1.?f.x-f.y:f.x+f.y-1.)*80.;
  st=max(st,smoothstep(2.6,1.3,dg)*inx*iny*.8);
  vec3 iron=vec3(.0050,.0052,.0068)+uNeon*(.012+.34*soft(ps+vec2(0.,3.)))*uPower+uNeon*wide(ps)*.12;
  col=mix(col,iron,st*.94);

  /* channel letters: a dark tin box with a glass tube in it */
  vec4 t=texture(uText,ps/vec2(1080.,1920.));float cov=t.a,pw=t.g;
  float sd=textureLod(uText,(ps+vec2(-5.,-6.))/vec2(1080.,1920.),0.).a; /* side of the box */
  vec3 tin=vec3(.0085,.0085,.011)*(1.+.7*vn(ps*.09))+uNeon*wide(ps)*.05;
  col=mix(col,tin*.5,sd*(1.-cov)*mix(.35,.9,step(.3,textureLod(uText,ps/vec2(1080.,1920.),2.).g)));
  float e=1.6;float edge=cov*(1.-min(min(texture(uText,(ps+vec2(e,0.))/vec2(1080.,1920.)).a,texture(uText,(ps-vec2(e,0.))/vec2(1080.,1920.)).a),min(texture(uText,(ps+vec2(0.,e))/vec2(1080.,1920.)).a,texture(uText,(ps-vec2(0.,e))/vec2(1080.,1920.)).a)));
  vec3 face=mix(tin*1.05+vec3(.0012),uNeon*.46,pw);
  face+=edge*(vec3(.0085,.0085,.011)+uNeon*pw*1.1);
  /* the tube runs along the spine of every stroke */
  float sp=textureLod(uText,ps/vec2(1080.,1920.),3.).a;float spine=smoothstep(.60,.93,sp)*cov;
  face+=(uNeon*2.0+vec3(1.,.72,.55)*.62*smoothstep(.82,1.,sp))*spine*pw*(.88+.12*sin(ps.x*.21+ps.y*.13));
  face+=vec3(.004)*spine*(1.-pw);
  col=mix(col,face,cov*mix(.30,1.,smoothstep(.02,.2,pw)));mask=cov*step(.35,pw);
  col+=uNeon*(soft(ps)*.20+wide(ps)*.23)*(1.-cov*.6);

  /* the block: cornice and top floors */
  float top=1236.;float bl=smoothstep(-1.2,1.2,pb.y-top);
  if(bl>0.){
    float y=pb.y-top;vec3 stone=lin(vec3(.34,.30,.28))*(.55+.5*fbm(pb*.012))*(.9+.2*vn(pb*.25));
    float spill=exp(-y/210.);vec3 L=vec3(.040,.034,.040)+uNeon*uPower*(.085*spill*(y<62.?1.8:1.));
    float cor=smoothstep(66.,58.,y);stone*=mix(1.,1.35,cor)*(1.-.75*smoothstep(3.,0.,abs(y-64.)))*(1.-.5*smoothstep(3.,0.,abs(y-26.)));
    vec3 w=stone*L*1.6;w*=1.-.55*smoothstep(64.,120.,y)*smoothstep(150.,120.,y);
    vec2 g=vec2(pb.x/180.,(y-104.)/212.);vec2 id=floor(g);vec2 fr=(fract(g)-.5)*vec2(180.,212.);
    if(id.y>=0.&&id.y<${ROWS}.&&id.x>=0.&&id.x<${COLS}.){
      float wd=sdBox(fr,vec2(43.,70.));float in_=smoothstep(1.2,-1.2,wd);
      w*=1.-.45*smoothstep(12.,0.,wd)*(1.-in_);w+=stone*L*1.5*smoothstep(9.,5.,abs(wd-9.))*step(0.,wd);
      vec2 lv=win(int(id.x+id.y*${COLS}.));
      vec3 hue=lv.y<.5?mix(vec3(1.,.58,.24),vec3(1.,.74,.44),lv.y*2.):mix(vec3(.42,.62,1.),vec3(.55,.80,1.),lv.y*2.-1.);
      float cur=smoothstep(17.+10.*hash(id+4.),27.+10.*hash(id+4.),abs(fr.x));float fold=.7+.3*sin(fr.x*.75+vn1(fr.y*.03)*2.);
      vec3 room=hue*(.55+.45*smoothstep(80.,-60.,fr.y))*mix(1.,.34*fold,cur);
      /* somebody lives here */
      vec2 q=fr-vec2((hash(id+7.)-.5)*34.,24.);float man=min(length(q*vec2(1.12,.92)+vec2(0.,19.))-9.5,(length((q-vec2(0.,42.))/vec2(27.,44.))-1.)*24.);man=min(man,sdBox(q-vec2(0.,-4.),vec2(4.,8.)));
      if(hash(id+13.)>.52)room*=1.-.93*smoothstep(2.,-2.,man);
      float bar=min(abs(fr.x),abs(fr.y+20.));room*=1.-.85*smoothstep(3.2,1.6,bar);
      vec3 glass=vec3(.006,.007,.011)+uNeon*uPower*.010*spill*2.;
      w=mix(w,glass+room*lv.x*.80,in_);
      w+=hue*lv.x*.030*exp(-max(wd,0.)/26.)*(1.-in_);
    }
    col=mix(col,w,bl);mask*=1.-bl;
  }
  return col;
}`;

const NEON: Record<string, [number, number, number]> = { red: [1, 0.115, 0.055], green: [0.1, 1, 0.42], white: [1, 0.78, 0.55], amber: [1, 0.43, 0.06] };

export const rooftopSign: SetModule = {
  fonts: ['abril', 'ibarra'],
  build: ({ reel, tl, seed }) => {
    const written = tl.beats.filter((b) => b.text);
    const box = { x: SAFE.x + 44, y: SAFE.y + 40, w: SAFE.w - 88, h: 752 };
    const blocks = setStack(
      written.map((b, i) => ({ beat: b.index, text: b.text, face: { font: 'abril', weight: 400, tracking: 0.012 }, scale: b.role === 'body' ? 0.86 : 1, leading: 1.04, align: 'center', before: i ? 0.42 : 0, maxLines: 2 })),
      box,
      { min: 76 * reel.textScale, max: 160 * reel.textScale, valign: 'middle' },
    );
    const r = rng(seed + 17);
    // tubes catch in their own time: a few false starts, then steady
    const starts = new Map<string, { flips: number[]; hum: number }>();
    for (const b of blocks) for (const w of b.words) starts.set(`${b.beat}:${w.index}`, { flips: Array.from({ length: r.int(2, 4) }, () => r.range(0.03, 0.34)).sort((a, z) => a - z), hum: r() });
    const all = blocks.flatMap((b) => b.words);
    const sick = all[r.int(0, all.length - 1)]!; // one word never quite works
    const D = tl.duration;
    const offAt = D - 0.62;
    const power = (w: { beat: number; index: number }, t: number) => {
      const b = tl.beats[w.beat]!;
      if (t < 0 || t >= offAt + 0.05 * (w.index % 3)) return 0;
      const s = starts.get(`${w.beat}:${w.index}`)!;
      const k = t - b.start - w.index * (b.index === 0 ? 0.05 : 0.09) + 0.08;
      if (k < 0) return 0;
      const n = s.flips.filter((f) => f < k).length;
      const settled = k > s.flips.at(-1)!;
      let v = settled ? 1 : n % 2 ? 0.85 : 0.12;
      v *= 0.955 + 0.045 * Math.sin(t * 61 + s.hum * 9);
      if (w.beat === sick.beat && w.index === sick.index && k > 1.1) {
        const z = Math.sin(t * 23) + Math.sin(t * 37.7) + Math.sin(t * 5.3);
        if (z > 1.55) v *= 0.22;
      }
      return v;
    };
    const lines = blocks.flatMap((b) => Array.from({ length: b.lines }, (_, l) => ({ beat: b.beat, y: b.words.find((w) => w.line === l)!.y, x0: Math.min(...b.words.filter((w) => w.line === l).map((w) => w.x)), x1: Math.max(...b.words.filter((w) => w.line === l).map((w) => w.x + w.w)) }))).slice(0, 6);
    const rows = new Float32Array(24);
    lines.forEach((l, i) => rows.set([l.y, l.x0, l.x1, 1], i * 4));
    const x0 = Math.min(...lines.map((l) => l.x0));
    const x1 = Math.max(...lines.map((l) => l.x1));
    const y0 = blocks[0]!.rect.y;
    const y1 = blocks.at(-1)!.rect.y + blocks.at(-1)!.rect.h;
    // people go to bed; the last window waits for the last line
    const windows = Array.from({ length: COLS * ROWS }, (_, i) => ({ on: r() < 0.6, off: r.range(0.12, 0.86) * D, hue: r() < 0.22 ? r.range(0.5, 1) : r.range(0, 0.49), lv: r.range(0.5, 1), i }));
    const lastOne = windows[COLS + 1]!;
    lastOne.on = true;
    lastOne.off = D + 9;
    lastOne.hue = 0.2;
    lastOne.lv = 1;

    return {
      scene: SCENE,
      stock: { ...STOCK, exposure: 1.42, bloom: 0.62, threshold: 0.7, halation: 0.26, vignette: 0.65, grain: 0.11, aberration: 2, lift: [0.002, 0.003, 0.008] },
      signatureY: 1128,
      frame: (t) => {
        const lit = new Float32Array((COLS * ROWS) / 2 * 4);
        windows.forEach((w, i) => {
          const back = smoothstep(D - 0.5, D, t) + (t < 0 ? 1 : 0); // lights return as the loop closes
          let v = w.on ? w.lv * Math.max(1 - smoothstep(w.off, w.off + 0.05, t), Math.min(1, back)) : 0;
          if (w.hue > 0.5) v *= 0.55 + 0.45 * Math.abs(Math.sin(t * 7.1 + i) * Math.sin(t * 3.3 + i * 2)); // a television
          lit.set([v, w.hue], i * 2);
        });
        const p = (w: { beat: number; index: number }) => power(w, t);
        const total = all.reduce((s, w) => s + p(w) * w.w, 0) / all.reduce((s, w) => s + w.w, 0);
        const rise = easeInOut(Math.max(0, Math.min(1, t / D)));
        const loopCam = tl.loop ? 0.5 - 0.5 * Math.cos((t / D) * Math.PI * 2) : rise;
        return {
          textKey: keyOf(blocks, p),
          // unlit letters are painted too: coverage without current
          paintText: (ctx) => {
            for (const b of blocks) for (const w of b.words) paintWords(ctx, [{ ...b, words: [w] }], () => Math.max(0.004, p(w)));
          },
          uniforms: {
            uNeon: NEON[String(reel.props.neon ?? 'red')] ?? NEON.red!,
            uCam: [drift(t, D, 1, 7), 24 - 48 * loopCam + drift(t, D, 2, 5), 1.0 + 0.035 * loopCam, 0],
            uBox: [x0, y0, x1, y1],
            uRows: rows,
            uLit: lit,
            uPower: total,
          },
        };
      },
    };
  },
};
