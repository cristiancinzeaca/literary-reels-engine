import { clamp, drift, easeOut, noise1, rng, smoothstep } from '../../core/math.ts';
import { beatsOfReel } from '../../core/timeline.ts';
import { STOCK } from '../gl/pipeline.ts';
import { applyFace, isShown, type Face } from '../type/layout.ts';
import type { SetModule } from './types.ts';

/*
 * The till roll. Each line of the story comes out of the printer with the small, indifferent noise
 * of every purchase. Nothing is revealed: it is charged.
 */
const SLOT = 1204;
const SCENE = /* glsl */ `
uniform vec4 uPaper;  // sway x, rotation, tear lift, printing shake
uniform vec4 uCam;    // x, y, zoom, lamp flicker
uniform float uTop;   // y of the upper edge of the paper
vec3 shopAt(vec2 p){
  /* the supermarket behind, completely out of focus */
  vec3 c=mix(vec3(.020,.030,.034),vec3(.050,.066,.066),smoothstep(1300.,100.,p.y));
  for(int i=0;i<16;i++){vec3 h=hash3(vec2(float(i)*3.1,4.));vec2 o=vec2(h.x*1240.-80.,90.+h.y*1000.);float r=34.+h.z*62.;float d=length(p-o);
    float b=smoothstep(r,r-9.,d)*(.6+.4*smoothstep(r-26.,r-2.,d));vec3 k=h.z>.72?vec3(1.,.30,.16):h.z>.46?vec3(1.,.74,.36):h.z>.2?vec3(.62,.92,.95):vec3(.35,.85,.45);c+=k*b*(.045+.12*h.y*h.x);}
  float tube=smoothstep(34.,0.,abs(p.y-150.-p.x*.05)-14.)*smoothstep(-100.,300.,p.x);c+=vec3(.75,.95,.92)*tube*.22*uCam.w;
  return c;}
vec3 scene(vec2 px,inout float mask){
  vec2 p=(px-vec2(540.,1000.))/uCam.z+vec2(540.,1000.)+uCam.xy;
  vec3 col=shopAt(p*vec2(1.,1.)-uCam.xy*.6);
  /* counter */
  float ct=smoothstep(-6.,6.,p.y-1330.);col=mix(col,vec3(.030,.031,.034)*(1.+.8*smoothstep(1330.,1900.,p.y))+vec3(.10,.12,.12)*exp(-(p.y-1330.)/26.)*.5,ct);
  /* paper: it leans back as it grows and its edges are never straight */
  vec2 q=p;q.y-=uPaper.z;q-=vec2(540.,${SLOT}.);q=rot(-uPaper.y*smoothstep(0.,-900.,q.y))*q;
  float up=max(-q.y,0.);float lean=1.+up*up*.00000013;q.x*=lean;q.x-=uPaper.x*pow(up/900.,2.);q.y=-up*(1.+up*.000085)-min(-q.y,0.);
  q+=vec2(540.,${SLOT}.);q.x+=uPaper.w*.6;
  float half0=446.;float wav=5.*sin(q.y*.006+uSeed)+2.*sin(q.y*.021);
  float ex=abs(q.x-540.)-half0;float on=smoothstep(1.2,-1.2,ex)*step(q.y,${SLOT}.)*smoothstep(uTop-1.,uTop+1.,q.y+5.*abs(fract(q.x/22.)-.5)*2.);
  /* its shadow on whatever is behind */
  float sh=smoothstep(70.,-40.,abs(p.x-566.)-half0)*smoothstep(uTop-20.,uTop+90.,q.y)*step(p.y,1330.);col*=1.-.45*sh;
  if(on>.001){
    float curl=(q.x-540.)/half0;float n=.055*sin(q.y*.0047+uSeed*.3)+.10*curl*curl*curl;
    float light=.80+.24*smoothstep(-900.,200.,q.y-1000.)+n*1.3-.20*pow(abs(curl),4.);
    vec3 paper=vec3(.80,.795,.765)*light*(.965+.05*vn(q*vec2(.7,.12))+.02*vn(q*.9));
    paper*=1.-.05*smoothstep(.75,1.,vn(vec2(3.,q.y*.012)));
    vec3 ink=vec3(.022,.021,.034);
    float there=smoothstep(2.,14.,q.y);vec3 w=words(q)*there;float a=texture(uAux,q/vec2(1080.,1920.)).a*there;
    /* thermal head: rows of dots, one of them tired */
    float rows=.86+.14*sin(q.y*2.1);float tired=1.-.55*smoothstep(3.,0.,abs(q.x-(214.+uSeed*.03)));float fade=.90+.10*vn(q*.05);
    float k=rows*tired*fade;mask=w.x*on;
    paper=mix(paper,ink,min(1.,w.x*(.72+.28*k)));paper=mix(paper,ink,a*k*.92);
    col=mix(col,paper,on);
  }
  /* the printer */
  float body=smoothstep(3.,-3.,sdBox(p-vec2(540.,${SLOT + 190}.),vec2(560.,186.))-10.);
  if(body>.001){
    float lip=p.y-${SLOT}.;vec3 pl=vec3(.026,.027,.030)*(1.+.5*fbm(p*.03))+vec3(.30,.36,.36)*.18*exp(-abs(lip-18.)/7.)+vec3(.20,.24,.24)*.05*smoothstep(150.,0.,lip);
    float teeth=smoothstep(1.5,-1.5,lip-7.-5.*abs(fract(p.x/22.)-.5)*2.);pl=mix(pl,vec3(.14,.15,.155),teeth);
    float slot=smoothstep(10.,0.,abs(lip-2.));pl*=1.-.8*slot*smoothstep(470.,430.,abs(p.x-540.));
    vec2 led=p-vec2(930.,${SLOT + 74}.);pl+=vec3(.10,1.,.32)*(smoothstep(8.,5.,length(led))*2.2+.10*exp(-length(led)/22.))*(.55+.45*step(.0,sin(uT*9.))*step(.01,abs(uPaper.w)));
    col=mix(col,pl,body*(1.-on));}
  return col;}
`;

const MONO: Face = { font: 'plex', weight: 600 };
const L = 128;
const R = 952;

type Row = { y: number; left: string; right: string; beat: number; size: number };

export const receipt: SetModule = {
  fonts: ['plex'],
  build: ({ reel, tl, seed }) => {
    const m = document.createElement('canvas').getContext('2d')!;
    const size = 66 * reel.textScale;
    const width = (s: string, px: number) => {
      applyFace(m, MONO, px);
      return m.measureText(s).width;
    };
    const wrap = (s: string, px: number, max: number): string[] => {
      const out: string[] = [];
      for (const w of s.split(/\s+/).filter(Boolean)) {
        const last = out[out.length - 1];
        if (last !== undefined && width(`${last} ${w}`, px) <= max) out[out.length - 1] = `${last} ${w}`;
        else out.push(w);
      }
      return out;
    };
    // the roll, laid out once from top to bottom
    const shop = String(reel.props.shop ?? 'GRACIAS POR SU VISITA');
    const date = String(reel.props.date ?? '');
    const beats = beatsOfReel(reel);
    const rows: Row[] = [];
    const blocks: { beat: number; h: number }[] = [];
    let y = 96 + 66 * wrap(shop, 54, R - L).length + (date ? 50 : 0) + 64;
    const headH = y;
    beats.forEach((b, i) => {
      // a voice at the till: the paper runs on, blank, and the question is written there
      if (!b.text) {
        y += b.say ? 168 : 0;
        return blocks.push({ beat: i, h: b.say ? 168 : 0 });
      }
      const [concept = '', price = ''] = b.text.replace(/[*~]/g, '').split('|').map((x) => x.trim());
      const px = size * (b === reel.close || i === 0 ? 1.06 : 1);
      const lh = px * 1.2;
      const top = y;
      const lines = wrap(concept, px, R - L);
      const pw = price ? width(price, px) : 0;
      y += 14;
      lines.forEach((l, j) => {
        const fits = j === lines.length - 1 && price && width(l, px) + pw + 40 <= R - L;
        rows.push({ y: y + px * 0.8, left: l, right: fits ? price : '', beat: i, size: px });
        y += lh;
        if (j === lines.length - 1 && price && !fits) {
          rows.push({ y: y + px * 0.8, left: '', right: price, beat: i, size: px });
          y += lh;
        }
      });
      y += 26;
      return blocks.push({ beat: i, h: y - top });
    });
    const itemsEnd = y;
    const signH = 246;
    const r = rng(seed + 5);
    const number = Array.from({ length: 13 }, () => r.int(0, 9)).join('');

    /** How much paper is out at time t. It advances in the short jerks of a stepper motor. */
    const fed = (t: number): { s: number; busy: boolean } => {
      let s = headH;
      let busy = false;
      for (const b of blocks) {
        if (!b.h) continue;
        const at = tl.beats[b.beat]!.start - 0.12;
        const dur = 0.42 + 0.012 * beats[b.beat]!.text.length;
        const u = clamp((t - at) / dur);
        if (u > 0 && u < 1) busy = true;
        const step = 9;
        s += b.h * (u >= 1 ? 1 : (Math.floor(u * step) + smoothstep(0.1, 0.75, (u * step) % 1)) / step);
      }
      if (tl.signature) {
        const u = clamp((t - tl.signature.in + 0.75) / 0.55);
        if (u > 0 && u < 1) busy = true;
        s += signH * easeOut(u, 2);
      }
      return { s, busy };
    };
    const tears = beats.at(-1)!.animation === 'tear';

    return {
      scene: SCENE,
      ink: 'dark',
      stock: { ...STOCK, exposure: 1.12, bloom: 0.45, threshold: 0.95, halation: 0.18, vignette: 0.5, grain: 0.09, aberration: 1.2, saturation: 1 },
      auxSize: [1080, 1920],
      signatureY: SLOT - 128,
      signatureX: 640,
      signatureInk: 'blue',
      subtitleY: SLOT - 26,
      subtitleInk: 'dark',
      frame: (t) => {
        const { s, busy } = fed(t);
        const D = tl.duration;
        const off = SLOT - s; // paper y -> page y
        const key = s.toFixed(1);
        const torn = tears ? smoothstep(tl.beats.at(-1)!.end + 0.45, tl.beats.at(-1)!.end + 0.62, t) : 0;
        return {
          textKey: key,
          paintText: (ctx) => {
            for (const w of rows) {
              const yy = w.y + off;
              if (yy < -80 || yy > SLOT + 80 || !isShown(w.beat)) continue;
              applyFace(ctx, MONO, w.size);
              ctx.fillStyle = 'rgb(255,255,0)';
              ctx.fillText(w.left, L, yy);
              if (w.right) ctx.fillText(w.right, R - ctx.measureText(w.right).width, yy);
            }
          },
          auxKey: key,
          paintAux: (ctx) => {
            ctx.fillStyle = '#000';
            const line = (yy: number) => {
              ctx.fillStyle = '#000';
              for (let x = L; x < R; x += 22) ctx.fillRect(x, yy, 13, 4);
            };
            applyFace(ctx, MONO, 54);
            ctx.textAlign = 'center';
            wrap(shop, 54, R - L).forEach((l, i) => ctx.fillText(l, 540, 138 + i * 66 + off));
            const base = 138 + 66 * wrap(shop, 54, R - L).length;
            if (date) {
              applyFace(ctx, { font: 'plex', weight: 500 }, 36);
              ctx.textAlign = 'center';
              ctx.fillText(date, 540, base - 6 + off);
            }
            ctx.textAlign = 'left';
            line(headH - 30 + off);
            // leaders between concept and price
            for (const w of rows) if (w.right && w.left) {
              applyFace(ctx, MONO, w.size);
              const a = L + ctx.measureText(w.left).width + 18;
              const z = R - ctx.measureText(w.right).width - 14;
              for (let x = a; x < z; x += 20) ctx.fillRect(x, w.y + off - 5, 5, 5);
            }
            if (tl.signature) {
              line(itemsEnd + 6 + off);
              applyFace(ctx, { font: 'plex', weight: 500 }, 30);
              ctx.fillText('FIRMA DEL CLIENTE', L, itemsEnd + 52 + off);
              ctx.fillRect(L, itemsEnd + 190 + off, R - L, 3);
              ctx.fillText(number, L, itemsEnd + 228 + off);
            }
          },
          uniforms: {
            uPaper: [14 * noise1(t * 0.5, 3) + drift(t, D, 5, 8), 0.010 * noise1(t * 0.4, 7), -torn * 26, busy ? 2.4 * Math.sin(t * 190) : 0],
            uCam: [drift(t, D, 1, 8), drift(t, D, 2, 6) + (busy ? 0.8 * Math.sin(t * 150) : 0), 1.0 + 0.035 * smoothstep(0, D, t), 1 + 0.05 * noise1(t * 11, 2)],
            uTop: off - 30,
          },
        };
      },
    };
  },
};
