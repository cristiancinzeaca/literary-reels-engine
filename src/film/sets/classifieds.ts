import { clamp, drift, easeInOut, easeOut, lerp, noise1, rng, smoothstep, TAU } from '../../core/math.ts';
import { STOCK } from '../gl/pipeline.ts';
import { applyFace, isShown, paintWords, setStack } from '../type/layout.ts';
import { keyOf } from './common.ts';
import type { SetModule } from './types.ts';

/*
 * A page of small ads under a lamp. The camera skims it, stops at one box and reads.
 * Everything else on the page is also written: it rewards whoever pauses the video.
 */
const Z = 2.22; // the ad is set at screen size and printed this much smaller
const AD = { x: 332, y: 640, w: 416 };
const COLS = [{ x: 18, w: 290 }, { x: 772, w: 290 }];

const FILLER = [
  ['COMPRO', 'tiempo perdido. Pago al contado.'],
  ['SE TRASPASA', 'amistad de veinte años por no poder atender.'],
  ['PROFESOR', 'de silencio. Clases particulares.'],
  ['ALQUILO', 'habitación interior, sin vistas al futuro.'],
  ['PERDIDO', 'perro que atendía por Destino. Ya no atiende.'],
  ['CAMBIO', 'razón por abrazo. Urge.'],
  ['VIUDO', 'formal busca viuda para discutir. Tardes.'],
  ['PIANO', 'vertical, propietario horizontal. Los herederos no tocan.'],
  ['SE OFRECE', 'culpable con experiencia. Referencias familiares.'],
  ['RELOJERO', 'arregla relojes. Tiempo, no.'],
  ['BICICLETA', 'estática. Ha llegado muy lejos.'],
  ['SE NECESITA', 'optimista a media jornada.'],
  ['COLCHÓN', 'seminuevo, sueños sin usar.'],
  ['LORO', 'se ofrece. Sabe demasiado.'],
  ['REGALO', 'consejos. Yo no los uso.'],
  ['MUDANZAS', 'interiores. Presupuesto sin compromiso.'],
  ['VENDO', 'paraguas por cambio de carácter.'],
  ['SEÑORA', 'cuida enfermos imaginarios. Seriedad.'],
  ['DESAPARECIDO', 'el sentido común. Se gratificará.'],
  ['TRADUCTOR', 'de suspiros. Matrimonios, consultar.'],
  ['OCASIÓN:', 'última oportunidad, prorrogada.'],
  ['CLASES', 'de olvidar. Traer recuerdos de casa.'],
  ['SE BUSCA', 'testigo de una vida normal.'],
  ['ESCALERA', 'de caracol, sin prisa.'],
  ['SE VENDE', 'silencio de matrimonio, cuarenta años, muy completo.'],
  ['PORTERO', 'de noche busca día.'],
] as const;

const SCENE = /* glsl */ `
uniform vec4 uCam;    // centre x,y on the page, zoom, roll
uniform vec4 uVel;    // motion blur vector on the page, _, _
uniform vec4 uFocus;  // y in focus (page), half band, blur, wax colour 0 red 1 blue
uniform vec4 uRing;
vec4 tx(vec2 p,float lod){return textureLod(uText,p/vec2(1080.,1920.),lod);}
vec3 scene(vec2 px,inout float mask){
  /* the page lies on a table: the far edge is smaller */
  vec2 q=(px-vec2(540.,760.));float persp=1.+q.y*-.000055;q=rot(uCam.w)*q*persp;
  vec2 p=q/uCam.z+uCam.xy;
  bool on=p.x>-14.&&p.x<1094.&&p.y>-10.&&p.y<1930.;
  float fib=vn(p*vec2(1.1,.35))*.5+vn(p*vec2(.32,1.3)+3.)*.5;float pulp=smoothstep(.80,.95,vn(p*.82+9.));
  vec3 sheet=lin(vec3(.785,.775,.735))*(.90+.17*fbm(p*.010))*(.94+.11*fib)*(1.-.16*pulp);
  /* yesterday's news shows through from the other side */
  vec2 bk=vec2(1080.-p.x+7.,mod(p.y+640.,1900.));sheet*=1.-.075*textureLod(uText,bk/vec2(1080.,1920.),2.6).a*step(.0,bk.x);
  /* folds */
  float f1=p.y-560.;sheet*=1.-.13*smoothstep(2.2,0.,abs(f1))+.05*smoothstep(16.,2.,abs(f1))*sign(f1);
  float f2=p.x-756.;sheet*=1.-.09*smoothstep(1.8,0.,abs(f2));
  /* coffee ring */
  float rr=length((p-uRing.xy)*vec2(1.,1.02)),ra=atan(p.y-uRing.y,p.x-uRing.x);float rg=abs(rr-uRing.z-2.*vn(vec2(ra*2.+4.,1.)))-1.6;
  float stain=smoothstep(2.4,-1.,rg)*(.35+.75*vn(vec2(ra*1.6+7.,3.)));stain+=.10*smoothstep(uRing.z,uRing.z-3.,rr)*(.4+.6*fbm(p*.05));
  sheet=mix(sheet,sheet*lin(vec3(.70,.50,.33)),sat(stain));
  /* ink */
  float off=max(abs(p.y-uFocus.x)-uFocus.y,0.);float bl=sat(off/120.)*uFocus.z;
  float cov=0.,fl=0.;float vl=length(uVel.xy);
  if(vl>1.){for(int i=0;i<9;i++){vec4 t=tx(p+uVel.xy*(float(i)/8.-.5),1.);cov+=t.a*t.g;}cov/=9.;}
  else{
    vec4 t=tx(p,0.);float s0=t.a*t.g;fl=t.b;
    /* letterpress squeeze: ink spreads into the fibre */
    float grow=smoothstep(.30,.62,s0+(fib-.5)*.34);s0=mix(s0,grow,.55);
    float s1=soft(p),s2=wide(p);cov=bl<.35?mix(s0,s1,bl/.35):mix(s1,s2,(bl-.35)/.65);
    mask=t.a*t.g*step(.5,fl)*(1.-step(.30,bl));
  }
  float starve=smoothstep(.20,.52,fbm(p*.19+3.)+.35*vn(p*1.9)-.16);
  vec3 ink=lin(vec3(.135,.125,.125));vec3 c=mix(sheet,ink,cov*mix(.74,.97,starve));
  /* wax pencil, catching only the high fibres */
  vec4 a=texture(uAux,p/vec2(1080.,1920.));float grain=smoothstep(.22,.62,fib*.65+vn(p*2.1)*.35+a.r*.22);
  vec3 wax=uFocus.w>.5?lin(vec3(.13,.24,.55)):lin(vec3(.74,.085,.065));c=mix(c,wax*(.85+.3*fib),a.r*grain*.92);
  /* lamp from the left, dusk everywhere else */
  vec2 d=(px-vec2(300.,560.))/vec2(980.,1120.);float r=dot(d,d);
  vec3 L=vec3(1.,.885,.72)*(1.55*exp(-r*1.35)+.045)+vec3(.24,.36,.56)*.17*smoothstep(100.,1300.,px.x+px.y*.2);
  float crease=1.+.035*(fbm(p*.006+20.)-.5)*4.;
  vec3 col=c*L*crease;
  if(!on)col=lin(vec3(.10,.07,.05))*(.6+.5*vn(p*vec2(.02,.4)))*L*.7;
  return col;
}`;

export const classifieds: SetModule = {
  fonts: ['abril', 'standard', 'ibarra', 'fell'],
  build: ({ reel, tl, seed }) => {
    const written = tl.beats.filter((b) => b.text);
    const r = rng(seed + 83);
    const name = reel.signature && !reel.signature.image ? reel.signature.name : '';
    const inner = { x: 0, y: 0, w: 842, h: name ? 760 : 850 };
    const blocks = setStack(
      written.map((b, i) => ({
        beat: b.index,
        text: b.text,
        face: b.role === 'hook' ? { font: 'abril' as const } : { font: 'standard' as const, weight: 700 },
        scale: b.role === 'hook' ? 1.55 : 1,
        leading: b.role === 'hook' ? 0.98 : 1.12,
        align: 'center' as const,
        before: i === 1 ? 0.62 : b.role === 'close' ? 0.66 : 0.34,
        maxLines: 3,
      })),
      inner,
      { min: 68 * reel.textScale, max: 108 * reel.textScale, valign: 'top' },
    );
    const bodyEnd = blocks.at(-1)!.rect.y + blocks.at(-1)!.rect.h;
    const contentH = bodyEnd + (name ? 104 : 20);
    const adH = (contentH + 96) / Z;
    // place the ad so that, at reading distance, it sits inside the safe area
    const toPage = (y: number) => AD.y + (48 + y) / Z;
    const toPageX = (x: number) => AD.x + (AD.w - inner.w / Z) / 2 + x / Z;

    const page = (ctx: CanvasRenderingContext2D, prog: (w: { beat: number }) => number, sign: number) => {
      const ink = 'rgb(255,235,0)';
      ctx.fillStyle = ink;
      ctx.strokeStyle = ink;
      const head = String(reel.props.paper ?? 'El Diario de Ayer');
      ctx.textAlign = 'center';
      applyFace(ctx, { font: 'fell' }, 92);
      ctx.textAlign = 'center';
      ctx.fillText(head, 540, 132, 1000);
      const rule = (x0: number, y0: number, x1: number, y1: number, w: number) => {
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      };
      rule(18, 158, 1062, 158, 3.2);
      rule(18, 164, 1062, 164, 1);
      applyFace(ctx, { font: 'standard', italic: true }, 17);
      ctx.fillText('Se publica todos los días menos hoy', 540, 184);
      rule(18, 194, 1062, 194, 1);
      applyFace(ctx, { font: 'standard', weight: 700, tracking: 0.02 }, 38);
      ctx.textAlign = 'center';
      ctx.fillText('Anuncios por palabras', 540, 238);
      rule(18, 256, 1062, 256, 1.6);
      rule(320, 256, 320, 1920, 0.9);
      rule(760, 256, 760, 1920, 0.9);
      // small ads
      const list = [...FILLER];
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(shuffle[i % shuffle.length]! * (i + 1));
        [list[i], list[j]] = [list[j]!, list[i]!];
      }
      let k = 0;
      const column = (x: number, w: number, from: number, to: number) => {
        let y = from;
        while (y < to) {
          const [kw, rest] = list[k++ % list.length]!;
          const size = 19.5;
          applyFace(ctx, { font: 'standard', weight: 700 }, size);
          const kwW = ctx.measureText(`${kw} `).width;
          ctx.textAlign = 'left';
          ctx.fillText(kw, x + 10, y + size);
          applyFace(ctx, { font: 'standard' }, size);
          let lx = x + 10 + kwW;
          let ly = y + size;
          for (const word of rest.split(' ')) {
            const ww = ctx.measureText(`${word} `).width;
            if (lx + ww > x + w + 4) {
              lx = x;
              ly += size * 1.14;
            }
            ctx.fillText(word, lx, ly);
            lx += ww;
          }
          y = ly + 13;
          rule(x + w * 0.36, y, x + w * 0.64, y, 0.9);
          y += 9;
        }
      };
      column(COLS[0]!.x, COLS[0]!.w, 270, 1920);
      column(COLS[1]!.x, COLS[1]!.w, 270, 1920);
      column(334, 412, 270, AD.y - 40);
      column(334, 412, AD.y + adH + 26, 1920);
      // the box
      ctx.lineWidth = 3.4;
      ctx.strokeRect(AD.x + 3, AD.y, AD.w - 6, adH);
      ctx.lineWidth = 1;
      ctx.strokeRect(AD.x + 9, AD.y + 6, AD.w - 18, adH - 12);
      ctx.save();
      ctx.translate(toPageX(0), toPage(0));
      ctx.scale(1 / Z, 1 / Z);
      paintWords(ctx, blocks, prog, { flag: () => 1 });
      if (name && sign > 0 && isShown(-1)) {
        applyFace(ctx, { font: 'standard', italic: true }, 48);
        ctx.textAlign = 'center';
        ctx.fillStyle = `rgb(255,${Math.round(235 * sign)},255)`;
        // "Razón: ..." is how a Spanish small ad says whom to ask
        ctx.fillText(`Razón: ${name}`, inner.w / 2, bodyEnd + 82, inner.w - 20);
      }
      ctx.restore();
    };
    const shuffle = Array.from({ length: 40 }, () => r());

    const D = tl.duration;
    const close = tl.beats.at(-1)!;
    const mid = { x: AD.x + AD.w / 2, y: AD.y + adH / 2 };
    const circle = { from: close.end + 0.35, dur: 1.15 };
    const focusAt = (t: number) => {
      let y = toPage(blocks[0]!.rect.y + blocks[0]!.rect.h / 2);
      for (const b of blocks.slice(1)) y = lerp(y, toPage(b.rect.y + b.rect.h / 2), easeInOut((t - tl.beats[b.beat]!.start + 0.4) / 0.5));
      return y;
    };
    const band = Math.max(...blocks.map((b) => b.rect.h / 2)) / Z + 5;
    const loops = Array.from({ length: 90 }, (_, i) => {
      const u = i / 89;
      const a = -2.2 + u * TAU * 1.13;
      const k = 1 + 0.035 * noise1(u * 5, seed) + 0.03 * u;
      // a hurried hand draws something between a circle and a box
      const sq = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 0.74);
      return [mid.x + sq(Math.cos(a)) * (AD.w / 2 + 24) * k, mid.y + sq(Math.sin(a)) * (adH / 2 + 30) * k] as const;
    });
    const camera = (t: number) => {
      // skim the page, brake, read
      const u = easeOut((t + 0.06) / 0.66, 4);
      const read = easeInOut((t - 0.7) / Math.max(1, close.end - 0.7));
      const out = easeInOut((t - circle.from + 0.1) / 1.5);
      const zoom = lerp(Z * 0.94, Z * lerp(1, 1.025, read), u) * lerp(1, 0.84, out);
      const fx = lerp(mid.x - 250, mid.x + drift(t, D, 1, 2), u);
      // keep the ad centred in the safe area (its middle is at 758 px, not at 960)
      const fy = lerp(mid.y - 330, mid.y + drift(t, D, 2, 2), u);
      return { x: fx, y: fy, zoom };
    };
    return {
      scene: SCENE,
      textSize: [2160, 3840],
      auxSize: [1080, 1920],
      stock: { ...STOCK, exposure: 1.05, bloom: 0.26, threshold: 0.95, halation: 0.08, vignette: 1.0, grain: 0.1, aberration: 1.6, saturation: 0.94, lift: [0.003, 0.004, 0.007] },
      signatureY: 1190,
      signatureInk: 'dark',
      ink: 'dark',
      press: 0.9,
      signsItself: true,
      frame: (t) => {
        const c = camera(t);
        const before = camera(t - 1 / 60);
        const after = camera(t + 1 / 60);
        const vel = [(after.x - before.x) * 0.9, (after.y - before.y) * 0.9] as const;
        const prog = (w: { beat: number }) => {
          const b = tl.beats[w.beat]!;
          return b.index === 0 ? 0.92 : 0.92 * smoothstep(b.start - 0.45, b.start, t);
        };
        const sign = tl.signature ? smoothstep(tl.signature.in, tl.signature.in + 0.7, t) : 0;
        const drawn = clamp((t - circle.from) / circle.dur);
        const settled = smoothstep(circle.from - 0.1, circle.from + 0.9, t);
        return {
          textKey: `${keyOf(blocks, prog)}|${sign.toFixed(2)}`,
          paintText: (ctx) => page(ctx, prog, sign),
          auxKey: drawn.toFixed(3),
          paintAux: (ctx) => {
            if (drawn <= 0) return;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            const n = Math.max(2, Math.floor(easeInOut(drawn) * loops.length));
            for (let i = 1; i < n; i++) {
              const press = 0.72 + 0.28 * noise1(i * 0.21, seed + 2);
              ctx.strokeStyle = `rgba(255,0,0,${press})`;
              ctx.lineWidth = 5.2 + 1.8 * noise1(i * 0.13, seed + 3);
              ctx.beginPath();
              ctx.moveTo(...loops[i - 1]!);
              ctx.lineTo(...loops[i]!);
              ctx.stroke();
            }
          },
          uniforms: {
            uCam: [c.x, c.y, c.zoom, -0.021 + drift(t, D, 3, 0.003)],
            uVel: [vel[0], vel[1], 0, 0],
            uFocus: [focusAt(t), band, 0.44 * (1 - settled) * smoothstep(0.35, 0.7, t), reel.props.pencil === 'blue' ? 1 : 0],
            uRing: [AD.x + AD.w + 96, AD.y + adH + 18, 74, 0],
          },
        };
      },
    };
  },
};
