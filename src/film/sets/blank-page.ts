import { clamp, drift, easeInOut, easeOut, lerp, noise1, rng, smoothstep } from '../../core/math.ts';
import { beatsOfReel } from '../../core/beats.ts';
import { GESTURES } from '../../core/templates-stories.ts';
import { STOCK } from '../gl/pipeline.ts';
import { applyFace, isShown, type PlacedWord } from '../type/layout.ts';
import { pageAlpha, pages, wordIn } from './common.ts';
import type { SetModule } from './types.ts';

/*
 * Nothing but letters. They are the actors: while the sentence says one thing, its body says another.
 */
const SCENE = /* glsl */ `
uniform vec4 uPage;   // paper r,g,b (linear), 1 = light ink
uniform vec4 uLight;  // x, y of the lamp, press depth, ghost
vec3 scene(vec2 px,inout float mask){
  float fib=fbm(px*.017)*.45+vn(px*vec2(.7,.7))*.3+vn(px*1.7)*.25;
  vec3 c=uPage.rgb*(.90+.18*fib);
  float d=length((px-uLight.xy)*vec2(1.,.72));c*=.70+.44*exp(-d*d/(820.*820.));
  vec3 w=words(px);mask=w.x;
  /* letterpress: the type bites the paper, and the bite has an edge in shadow and one in light */
  float a=wordsLod(px+vec2(1.6,2.1),1.2).x-wordsLod(px-vec2(1.6,2.1),1.2).x;c*=1.+a*uLight.z;
  float worn=smoothstep(.72,.93,vn(px*.37)*.45+fbm(px*.05)*.55);
  vec3 ink=mix(vec3(.013,.013,.015),vec3(1.10,1.06,.98),uPage.w);
  c=mix(c,ink,w.x*(1.-.10*worn));
  /* what was rubbed out never leaves entirely */
  c=mix(c,mix(c*.72,c*1.5,uPage.w),texture(uAux,px/vec2(1080.,1920.)).a*uLight.w);
  return c;}
`;
type Gesture = (typeof GESTURES)[number];
const PAGES: Record<string, readonly [number, number, number, number]> = {
  white: [0.86, 0.85, 0.82, 0],
  black: [0.018, 0.018, 0.021, 1],
  red: [0.50, 0.030, 0.022, 1],
};

export const blankPage: SetModule = {
  fonts: ['inter'],
  build: ({ reel, tl, seed }) => {
    const beats = beatsOfReel(reel);
    const k = reel.textScale;
    const box = { x: 90, y: 330, w: 900, h: 720 };
    const blocks = pages(tl, box, { face: { font: 'inter', weight: 600, tracking: -0.038 }, min: 104 * k, max: 176 * k, align: 'left', valign: 'middle', leading: 0.98, maxLines: 4, scale: { close: 1 } });
    const page = PAGES[String(reel.props.page ?? 'white')] ?? PAGES.white!;
    const gesture = (i: number): Gesture => ((GESTURES as readonly string[]).includes(beats[i]!.animation ?? '') ? (beats[i]!.animation as Gesture) : 'still');
    for (const b of blocks) {
      if (gesture(b.beat) !== 'whisper') continue;
      // a whisper is set small, but never smaller than a phone can show
      const f = 0.58;
      const cy = b.rect.y + b.rect.h / 2;
      for (const w of b.words) {
        w.x = box.x + (w.x - box.x) * f;
        w.y = cy + (w.y - cy) * f;
        w.size *= f;
        w.w *= f;
        for (const r of w.runs) {
          r.x = box.x + (r.x - box.x) * f;
          r.w *= f;
        }
      }
    }

    /** Letter by letter, because letters are who acts here. */
    const letters = blocks.map((b) => {
      const r = rng(seed + b.beat * 31);
      const m = document.createElement('canvas').getContext('2d')!;
      const out: { c: string; x: number; y: number; w: number; size: number; word: PlacedWord; italic: boolean; strike: boolean; a: number; b: number; d: number }[] = [];
      for (const w of b.words) for (const run of w.runs) {
        applyFace(m, w.face, w.size, run.italic);
        for (let i = 0; i < run.text.length; i++) {
          const x = run.x + m.measureText(run.text.slice(0, i)).width;
          const c = run.text[i]!;
          out.push({ c, x, y: w.y, w: m.measureText(c).width, size: w.size, word: w, italic: run.italic, strike: run.strike, a: r.gauss(), b: r.gauss(), d: r() });
        }
      }
      return { beat: b.beat, rect: b.rect, list: out };
    });

    const paint = (ctx: CanvasRenderingContext2D, t: number) => {
      for (const b of letters) {
        const at = tl.beats[b.beat]!;
        const last = b.beat === beats.length - 1;
        const out = pageAlpha(tl, b.beat, t, 0.22);
        if (!isShown(b.beat) || out <= 0 || t < at.start - 0.3) continue;
        const g = gesture(b.beat);
        const read = at.start + (at.end - at.start) * 0.72;
        const life = clamp((t - at.start) / Math.max(1, at.until - at.start));
        const after = t - read;
        const cx = b.rect.x + b.rect.w / 2;
        const cy = b.rect.y + b.rect.h / 2;
        b.list.forEach((l, i) => {
          const p = wordIn(tl, l.word, t, 0.14) * out;
          if (p <= 0.002) return;
          let [dx, dy, rot, sc, a] = [0, 0, 0, 1, p];
          if (g === 'tremble') {
            const amp = l.size * (0.006 + 0.030 * smoothstep(0, 0.7, life));
            dx = amp * (noise1(t * 13 + i * 3.1, 11) + 0.5 * noise1(t * 29 + i, 12));
            dy = amp * (noise1(t * 14 + i * 2.3, 13) + 0.5 * noise1(t * 31 + i, 14));
            rot = 0.05 * smoothstep(0.1, 0.9, life) * noise1(t * 9 + i * 1.7, 15);
          } else if (g === 'fall') {
            // the bravest letter goes first
            const go = after - 0.25 - l.d * 0.9;
            if (go > 0) {
              dy = 0.5 * 5200 * go * go;
              dx = l.a * 90 * go;
              rot = l.b * 2.2 * go;
            } else rot = after > 0 ? 0.02 * noise1(t * 20 + i, 3) : 0;
          } else if (g === 'drift') {
            const u = easeInOut(clamp((after - 0.1) / 2.6));
            dx = (l.x - cx) * 0.05 * u + l.a * 26 * u;
            dy = l.b * 34 * u;
            rot = l.a * 0.10 * u;
          } else if (g === 'sink') {
            const u = clamp((after - 0.1) / Math.max(1.2, at.until - read - 0.3));
            dy = 0.42 * b.rect.h * u * u + 5 * Math.sin(t * 1.6 + l.x * 0.01) * smoothstep(0, 0.3, u);
          } else if (g === 'shrink') {
            const u = last ? easeInOut(clamp((after - 0.2) / 2.4)) * 0.62 : easeInOut(clamp((after - 0.1) / 1.5)) * 0.8;
            sc = 1 - u;
            dx = (l.x - b.rect.x) * (sc - 1);
            dy = (l.y - cy) * (sc - 1);
          } else if (g === 'erase') {
            const edge = lerp(b.rect.x - 60, b.rect.x + b.rect.w + 80, easeInOut(clamp((after - 0.2) / 1.5)));
            a = p * (1 - smoothstep(0, 70, edge - l.x - 30 * Math.sin(t * 24)));
          } else if (g === 'tick') {
            const beat = Math.floor((t - at.start) * 1);
            const phase = (t - at.start) % 1;
            const kick = Math.exp(-phase * 9) * (beat >= 0 ? 1 : 0);
            rot = (beat % 2 ? 1 : -1) * 0.030 * (1 - Math.exp(-phase * 14)) + 0.05 * kick * (beat % 2 ? 1 : -1);
            const x = l.x - b.rect.x, y = l.y - cy;
            dx = x * (Math.cos(rot * 0.35) - 1) - y * Math.sin(rot * 0.35);
            dy = x * Math.sin(rot * 0.35);
            rot *= 0.35;
          } else if (g === 'whisper') a = p * 0.92;
          ctx.save();
          if (g === 'sink') {
            ctx.beginPath();
            ctx.rect(0, 0, 1080, b.rect.y + b.rect.h * 1.02);
            ctx.clip();
          }
          ctx.fillStyle = `rgb(255,${Math.round(255 * clamp(a))},0)`;
          ctx.translate(l.x + dx + (l.w * sc) / 2, l.y + dy - l.size * 0.3 * sc);
          ctx.rotate(rot);
          ctx.scale(sc, sc);
          applyFace(ctx, l.word.face, l.size, l.italic);
          ctx.fillText(l.c, -l.w / 2, l.size * 0.3);
          if (l.strike) ctx.fillRect(-l.w * 0.56, l.size * 0.035, l.w * 1.12, l.size * 0.07);
          ctx.restore();
        });
      }
    };
    /** Marks that stay on the page: the ghost of the erased, and the crowd behind an obsession. */
    const ghosts = (ctx: CanvasRenderingContext2D, t: number) => {
      for (const b of letters) {
        const at = tl.beats[b.beat]!;
        const g = gesture(b.beat);
        const out = pageAlpha(tl, b.beat, t, 0.3);
        if (out <= 0 || t < at.start) continue;
        const read = at.start + (at.end - at.start) * 0.72;
        if (g === 'erase') {
          ctx.fillStyle = `rgba(0,0,0,${0.55 * out * smoothstep(0.3, 1.5, t - read)})`;
          for (const l of b.list) {
            applyFace(ctx, l.word.face, l.size, l.italic);
            ctx.fillText(l.c, l.x + 2.5, l.y);
          }
        } else if (g === 'crowd') {
          const u = clamp((t - read) / Math.max(1, at.until - read - 0.4));
          const line = beats[b.beat]!.text.replace(/[*~|]/g, '');
          const n = Math.floor(90 * easeOut(u, 1.4));
          const r = rng(seed + 900);
          applyFace(ctx, { font: 'inter', weight: 600, tracking: -0.03 }, 46);
          for (let i = 0; i < n; i++) {
            const row = i % 30, col = Math.floor(i / 30);
            const x = -120 + col * 470 + r.range(-60, 60), y = 60 + row * 62 + r.range(-8, 8);
            const inside = y > b.rect.y - 60 && y < b.rect.y + b.rect.h + 60;
            ctx.fillStyle = `rgba(0,0,0,${(inside ? 0.16 : 0.62) * out})`;
            ctx.fillText(line, x, y);
          }
        }
      }
    };
    const marks = beats.some((_, i) => gesture(i) === 'erase' || gesture(i) === 'crowd');

    return {
      scene: SCENE,
      ink: page[3] ? 'light' : 'dark',
      stock: { ...STOCK, exposure: page[3] ? 1.1 : 1.06, bloom: page[3] ? 0.3 : 0.1, threshold: page[3] ? 0.9 : 1.5, halation: page[3] ? 0.14 : 0, vignette: 0.24, grain: 0.055, aberration: 0.4, weave: 0.3, flicker: 0.004 },
      signatureY: 1160,
      signatureInk: page[3] ? 'light' : 'dark',
      frame: (t) => {
        const D = tl.duration;
        return {
          textKey: t.toFixed(3),
          paintText: (ctx) => paint(ctx, t),
          auxKey: marks ? t.toFixed(2) : 'none',
          paintAux: (ctx) => ghosts(ctx, t),
          uniforms: { uPage: page, uLight: [430 + drift(t, D, 1, 70), 610 + drift(t, D, 2, 50), page[3] ? 0.1 : 0.34, 0.45] },
        };
      },
    };
  },
};
