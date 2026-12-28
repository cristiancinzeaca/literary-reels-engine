import { clamp, drift, easeOut, lerp, noise1, smoothstep } from '../../core/math.ts';
import { chatPlan, type ChatPlan } from '../../core/plans.ts';
import { beatsOfReel } from '../../core/beats.ts';
import { STOCK } from '../gl/pipeline.ts';
import { applyFace, isShown, setStack, type Face, type PlacedBlock } from '../type/layout.ts';
import type { SetModule } from './types.ts';

/*
 * A phone in a dark bedroom, close enough to read over somebody's shoulder. The interface is ours and
 * belongs to no brand. The drama happens where nobody else sees it: in the text field and in the three dots.
 */
const SCENE = /* glsl */ `
uniform vec4 uView;   // yaw, pitch, dx, dy
uniform vec4 uGlow;   // brightness, notification flash, dolly, _
/* the screen is a plane seen slightly from the side */
vec2 onScreen(vec2 px){
  vec2 p=(px-vec2(540.,900.))/1000.;p/=uGlow.z;p-=uView.zw/1000.;
  float w=1.+p.x*uView.x+p.y*uView.y;return p/w*1000.+vec2(540.,900.);}
float ph(vec2 q,float r){vec2 e=abs(q-vec2(540.,1010.))-vec2(506.,872.);return length(max(e+r,0.))-r+min(max(e.x,e.y)+r,0.);}
vec3 scene(vec2 px,inout float mask){
  vec2 q=onScreen(px);float d=ph(q,92.);
  /* what the light of the screen reaches: folds of a sheet, the edge of a pillow */
  vec2 s=px*.0021;float fold=fbm(s*vec2(1.,2.4)+vec2(1.5*fbm3(s*1.3),0.));float lit=exp(-max(d,0.)/210.);
  vec3 col=mix(vec3(.0035,.0040,.0065),vec3(.085,.094,.128)*(.35+1.3*fold),lit)*(.75+.25*uGlow.x);
  col+=vec3(.012,.008,.006)*smoothstep(900.,0.,length(px-vec2(1010.,120.)));
  /* metal rim and glass */
  float body=smoothstep(1.5,-1.5,d-15.);float rim=smoothstep(0.,7.,d)*smoothstep(15.,9.,d);
  float hl=.35+.65*smoothstep(-.4,1.,sin(atan(q.y-1010.,q.x-540.)*2.+.7+uView.x*6.));
  col=mix(col,vec3(.010,.011,.013)+vec3(.20,.21,.24)*rim*hl,body);
  float scr=smoothstep(1.2,-1.2,d+3.);
  if(scr>.001){
    vec2 uv=q/vec2(1080.,1920.);vec3 ui=lin(texture(uAux,uv).rgb);
    vec3 w=words(q);mask=w.x*scr;
    /* flag: 0 what they say, .5 what I say, 1 what I have not sent */
    vec3 ink=w.z>.75?lin(vec3(.93,.94,.97)):w.z>.25?lin(vec3(.985,.965,1.)):lin(vec3(.955,.962,.975));
    ui=mix(ui,ink,w.x);
    ui*=(1.16+.32*uGlow.y)*uGlow.x;
    /* fingerprints and the ghost of the room on the glass */
    float smear=smoothstep(.52,.74,fbm(q*.0062+3.))*.5;ui+=vec3(.55,.62,.80)*.0045*smear*(1.-w.x);
    ui+=vec3(.6,.7,1.)*.010*smoothstep(.55,1.,sin((q.x+q.y*.42)*.0021+uView.x*9.+1.1));
    col=mix(col,ui,scr);
  }
  return col;}
`;

const UI = { left: 74, right: 1006, head: 206, bottom: 1046, field: { y: 1082, h: 116 }, keys: 1262 } as const;
const C = { bg: '#0e1014', head: '#15181d', line: '#23272f', them: '#262b34', me: '#5f479a', field: '#1b1f26', dim: '#8b929f', bright: '#eef0f4', dot: '#a7adb9', key: '#1c2027', keyInk: '#5d6470', accent: '#e0a458' };
const TEXT: Face = { font: 'inter', weight: 500 };

type Bubble = { i: number; plan: ChatPlan; block: PlacedBlock; w: number; h: number; at: number };

export const chat: SetModule = {
  fonts: ['inter'],
  build: ({ reel, tl, seed }) => {
    const k = reel.textScale;
    const beats = beatsOfReel(reel);
    const plans = beats.map((b, i) => chatPlan(b, i, seed));
    const size = clamp(beats.length > 6 ? 54 : 60, 50, 64) * k;
    const start = (i: number) => tl.beats[i]!.start;
    const bubbles: Bubble[] = [];
    plans.forEach((p, i) => {
      if (p.hesitates || !p.message) return;
      const [block] = setStack([{ beat: i, text: p.message.replace(/[*~|]/g, ''), face: TEXT, scale: 1, align: 'left', leading: 1.24, maxLines: 7, hang: false }], { x: 0, y: 0, w: 690, h: 700 }, { min: 44, max: size, valign: 'top' });
      const w = Math.max(...block!.words.map((x) => x.x + x.w));
      bubbles.push({ i, plan: p, block: block!, w: Math.max(w, 96) + 76, h: block!.rect.h + 64, at: i === 0 ? -1 : start(i) + p.sentAt });
    });
    const contact = String(reel.props.contact ?? beats.find((b) => b.from && !/^(yo|me|i|mi)$/i.test(b.from))?.from ?? 'Mamá');
    const clockAt = /^(\d{1,2}):(\d{2})$/.exec(String(reel.props.time ?? '23:47'));
    const base = clockAt ? Number(clockAt[1]) * 60 + Number(clockAt[2]) : 1427;
    const stamp = (i: number) => {
      const m = (base + plans.slice(0, i).filter((p) => p.hesitates).length) % 1440;
      return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    };
    const seen = String(reel.props.seen ?? 'en línea');
    const signedAt = tl.signature ? tl.signature.in : null;

    /** 0..1: how open the "is writing" bubble is. */
    const dotsAt = (t: number): number => {
      let v = 0;
      plans.forEach((p, i) => {
        if (p.mine || !(p.typing > 0)) return;
        const a = start(i);
        const z = p.hesitates ? a + p.typing : a + p.sentAt;
        v = Math.max(v, smoothstep(a, a + 0.22, t) * (p.hesitates ? 1 - smoothstep(z, z + 0.25, t) : t < z ? 1 : 0));
      });
      return v;
    };
    const draftAt = (t: number): { value: string; i: number } => {
      for (const [i, p] of plans.entries()) {
        const u = t - start(i);
        if (!p.keys.length || u < p.keys[0]!.t || u >= p.sentAt) continue;
        return { value: p.keys.filter((x) => x.t <= u).at(-1)!.value, i };
      }
      return { value: '', i: -1 };
    };
    const lastKey = (t: number): string => {
      for (const [i, p] of plans.entries()) {
        const u = t - start(i);
        const h = p.keys.filter((x) => x.t <= u && u - x.t < 0.11).at(-1);
        if (h) return h.kind === 'delete' ? '⌫' : (h.value.at(-1) ?? '').normalize('NFD')[0]!.toUpperCase();
      }
      return '';
    };

    /** Where everything is at time t. The newest message pushes the others up. */
    const layout = (t: number) => {
      const dots = dotsAt(t);
      let y = UI.bottom - dots * 122;
      const dotsY = UI.bottom - 100;
      const placed: { b: Bubble; x: number; y: number; a: number }[] = [];
      for (const b of [...bubbles].reverse()) {
        const u = clamp((t - b.at) / 0.26);
        if (u <= 0) continue;
        const e = easeOut(u, 3);
        const swap = b.plan.typing > 0 && b.i > 0 ? 1 : e; // it takes the place of the dots
        y -= (b.h + 20) * swap;
        placed.push({ b, x: b.plan.mine ? UI.right - b.w : UI.left, y: y + 20 * (1 - e), a: e });
      }
      return { placed, dots, dotsY };
    };

    const paintUi = (ctx: CanvasRenderingContext2D, t: number) => {
      const { placed, dots, dotsY } = layout(t);
      const draft = draftAt(t);
      const round = (x: number, y: number, w: number, h: number, r: number | number[], c: string) => {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fill();
      };
      const write = (s: string, x: number, y: number, px: number, c: string, weight = 400, align: CanvasTextAlign = 'left') => {
        applyFace(ctx, { font: 'inter', weight }, px);
        ctx.textAlign = align;
        ctx.fillStyle = c;
        ctx.fillText(s, x, y);
        ctx.textAlign = 'left';
      };
      ctx.fillStyle = C.bg;
      ctx.fillRect(0, 0, 1080, 1920);
      for (const { b, x, y, a } of placed) {
        ctx.globalAlpha = a;
        const mine = b.plan.mine;
        round(x, y, b.w, b.h, mine ? [38, 38, 10, 38] : [38, 38, 38, 10], mine ? C.me : C.them);
        ctx.globalAlpha = 1;
      }
      if (dots > 0.01) {
        ctx.globalAlpha = dots;
        round(UI.left, dotsY + 20 * (1 - dots), 176, 92, [38, 38, 38, 10], C.them);
        for (let j = 0; j < 3; j++) {
          const p = Math.max(0, Math.sin(t * 6.2 - j * 0.75));
          ctx.fillStyle = C.dot;
          ctx.globalAlpha = dots * (0.35 + 0.65 * p);
          ctx.beginPath();
          ctx.arc(UI.left + 50 + j * 38, dotsY + 46 + 20 * (1 - dots) - 7 * p, 9.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      // header: over the messages, as they scroll under it
      ctx.fillStyle = C.head;
      ctx.fillRect(0, 0, 1080, UI.head + 178);
      ctx.fillStyle = C.line;
      ctx.fillRect(0, UI.head + 176, 1080, 2);
      write(stamp(Math.max(0, tl.beats.findLastIndex((b) => b.start <= t))), 110, UI.head + 2, 32, C.bright, 600);
      round(928, UI.head - 22, 52, 26, 7, '#3a404b');
      round(931, UI.head - 19, 13, 20, 4, C.accent); // nearly out of battery
      ctx.strokeStyle = C.dim;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(104, UI.head + 74);
      ctx.lineTo(82, UI.head + 98);
      ctx.lineTo(104, UI.head + 122);
      ctx.stroke();
      ctx.fillStyle = '#5b4a3a';
      ctx.beginPath();
      ctx.arc(186, UI.head + 98, 47, 0, Math.PI * 2);
      ctx.fill();
      write(contact.slice(0, 1).toUpperCase(), 186, UI.head + 115, 48, '#f0dfc8', 600, 'center');
      write(contact, 258, UI.head + 90, 47, C.bright, 600);
      const typing = dots > 0.5;
      write(typing ? 'escribiendo…' : seen, 258, UI.head + 137, 34, typing ? C.accent : C.dim, 500);
      // when there is nothing left to answer the keyboard goes away, and the author signs in its place
      const gone = signedAt === null ? 0 : smoothstep(signedAt - 0.75, signedAt - 0.15, t);
      ctx.save();
      ctx.translate(0, gone * 900);
      ctx.globalAlpha = 1 - gone;
      // text field
      round(UI.left - 14, UI.field.y, 830, UI.field.h, 58, C.field);
      const active = draft.i >= 0;
      if (!active) write('Mensaje', UI.left + 30, UI.field.y + 74, 44, '#5f6673', 400);
      ctx.fillStyle = active ? C.accent : '#3a3f49';
      ctx.beginPath();
      ctx.arc(962, UI.field.y + 58, 54, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = active ? '#1a1510' : '#7d8491';
      ctx.beginPath();
      ctx.moveTo(944, UI.field.y + 34);
      ctx.lineTo(990, UI.field.y + 58);
      ctx.lineTo(944, UI.field.y + 82);
      ctx.lineTo(953, UI.field.y + 58);
      ctx.closePath();
      ctx.fill();
      if (active && Math.sin(t * 7) > -0.3) {
        applyFace(ctx, { font: 'inter', weight: 500 }, 46);
        const shown = fieldText(ctx, draft.value);
        ctx.fillStyle = C.accent;
        ctx.fillRect(UI.left + 32 + ctx.measureText(shown).width, UI.field.y + 32, 4, 54);
      }
      // keyboard, half asleep under the buttons of the app
      const hit = lastKey(t);
      ['QWERTYUIOP', 'ASDFGHJKLÑ', '⇧ZXCVBNM⌫'].forEach((row, r) => {
        const cells = [...row];
        const w = 92;
        const x0 = 540 - (cells.length * w) / 2;
        cells.forEach((c, j) => {
          const on = c === hit;
          round(x0 + j * w + 5, UI.keys + r * 126 + 6, w - 10, 110, 14, on ? '#39404c' : C.key);
          write(c, x0 + j * w + w / 2, UI.keys + r * 126 + 76, 40, on ? C.bright : C.keyInk, 500, 'center');
        });
      });
      round(290, UI.keys + 3 * 126 + 6, 500, 104, 14, hit === ' ' ? '#39404c' : C.key);
      ctx.restore();
    };
    const fieldText = (ctx: CanvasRenderingContext2D, v: string): string => {
      // the field scrolls: show the end of what is being written
      let s = v;
      while (s.length > 1 && ctx.measureText(s).width > 720) s = s.slice(1);
      return s;
    };

    const paintText = (ctx: CanvasRenderingContext2D, t: number) => {
      const { placed } = layout(t);
      ctx.save();
      // old messages disappear under the header, words included
      ctx.beginPath();
      ctx.rect(0, UI.head + 178, 1080, 1920);
      ctx.clip();
      for (const { b, x, y, a } of placed) {
        if (!isShown(b.i)) continue;
        ctx.fillStyle = `rgb(255,${Math.round(a * 255)},${b.plan.mine ? 128 : 0})`;
        applyFace(ctx, TEXT, b.block.size);
        for (const w of b.block.words) for (const r of w.runs) ctx.fillText(r.text, x + 38 + r.x, y + 30 + w.y);
        applyFace(ctx, { font: 'inter', weight: 400 }, 25);
        ctx.fillStyle = `rgb(255,${Math.round(a * 105)},${b.plan.mine ? 128 : 0})`;
        const s = stamp(b.i);
        ctx.fillText(s, x + b.w - 30 - ctx.measureText(s).width, y + b.h - 15);
      }
      ctx.restore();
      const draft = draftAt(t);
      if (draft.i >= 0 && isShown(draft.i)) {
        applyFace(ctx, { font: 'inter', weight: 500 }, 46);
        ctx.fillStyle = 'rgb(255,255,255)';
        ctx.fillText(fieldText(ctx, draft.value), UI.left + 30, UI.field.y + 75);
      }
    };

    return {
      scene: SCENE,
      stock: { ...STOCK, exposure: 1.42, bloom: 0.46, threshold: 0.8, halation: 0.2, vignette: 0.5, grain: 0.085, aberration: 1.1, saturation: 1, lift: [0.001, 0.0015, 0.003] },
      auxSize: [1080, 1920],
      signatureY: 1168,
      frame: (t) => {
        const D = tl.duration;
        const l = layout(t);
        const moving = l.placed.some((p) => p.a < 1) || l.dots > 0 || (signedAt !== null && t > signedAt - 0.8 && t < signedAt);
        const minute = tl.beats.findLastIndex((b) => b.start <= t);
        const draft = draftAt(t);
        const key = `${moving ? t.toFixed(3) : `${l.placed.length}:${minute}:${signedAt !== null && t >= signedAt}`}|${draft.value}|${draft.i >= 0 ? Math.sin(t * 7) > -0.3 : ''}|${lastKey(t)}`;
        const flash = Math.max(0, ...bubbles.map((b) => (t > b.at && b.at > 0 && !b.plan.mine ? Math.exp(-(t - b.at) * 4.5) : 0)));
        const u = t / D;
        return {
          textKey: key,
          paintText: (ctx) => paintText(ctx, t),
          auxKey: key,
          paintAux: (ctx) => paintUi(ctx, t),
          uniforms: {
            uView: [lerp(0.055, 0.02, u) + drift(t, D, 1, 0.012), -0.035 + drift(t, D, 2, 0.008), drift(t, D, 3, 7), drift(t, D, 4, 6) + 2 * noise1(t * 1.3, 3)],
            uGlow: [0.97 + 0.03 * noise1(t * 2.2, 5), flash, lerp(0.985, 1.045, smoothstep(0, 1, u)), 0],
          },
        };
      },
    };
  },
};
