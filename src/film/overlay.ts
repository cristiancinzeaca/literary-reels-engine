import type { ResolvedReel } from '../core/resolve.ts';
import type { Timeline } from '../core/timeline.ts';
import { hashString, smoothstep } from '../core/math.ts';
import { canWrite, drawPen, penWidth, writeOut, type PenPlan } from '../core/pen.ts';
import { applyFace, setStack, type PlacedBlock } from './type/layout.ts';
import { SAFE, type SetInstance } from './sets/types.ts';

type Sub = { from: number; to: number; block: PlacedBlock; times: number[] };
const SIGN_SECONDS = 0.95;
const INK = { light: '#f3ecdc', dark: '#201a16', blue: '#1c3687' } as const;

/**
 * What is written on the print rather than in the scene: film subtitles, timed word by word to the
 * voice, and the author's autograph, signed live at the end of every story.
 */
export class Overlay {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private subs: Sub[];
  private typeset: PlacedBlock[] = [];
  private pen: { plan: PenPlan; x: number; y: number; k: number; weight: number } | null = null;
  private readonly cx: number;
  private lastKey = '';

  constructor(
    reel: ResolvedReel,
    private tl: Timeline,
    private set: SetInstance,
    private scale: number,
    private signImage: HTMLImageElement | null,
    /** When legibility is measured only the ink counts: no slip of paper, no shadows. */
    private bare = false,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.round(1080 * scale);
    this.canvas.height = Math.round(1920 * scale);
    this.ctx = this.canvas.getContext('2d')!;
    this.cx = set.signatureX ?? 540;
    const bottom = set.subtitleY ?? SAFE.bottom - 14;
    const grow = (reel.subtitleSize === 'large' ? 1.16 : 1) * reel.textScale;
    const signed = tl.signature;
    this.subs = tl.beats
      .filter((b) => b.say && reel.subtitles !== 'off' && (reel.subtitles === 'always' || !b.text))
      .map((b) => {
        const last = b.index === tl.beats.length - 1;
        // an unseen last line shares the end of the film with the autograph: it stands just above it
        const share = last && signed && !set.signsItself && set.subtitleInk !== 'dark' && set.signatureY > bottom - 300;
        const foot = share ? Math.min(bottom, set.signatureY - 84) : bottom;
        const box = { ...(set.subtitleBox ?? { x: SAFE.x + 25, w: SAFE.w - 50 }), y: foot - 270, h: 270 };
        const [block] = setStack(
          // an unseen voice is set in italics, as film subtitling does
          [{ beat: b.index, text: b.say, face: { font: 'ibarra', weight: 600, italic: !b.text }, scale: 1, align: 'center', leading: 1.12, maxLines: 3 }],
          box,
          { min: 50 * grow, max: (last ? 96 : 78) * grow, valign: 'bottom' },
        );
        const n = block!.words.length;
        const s = b.spoken;
        const times = block!.words.map((_, i) => (s.length ? s[Math.min(s.length - 1, s.length === n ? i : Math.round((i / Math.max(1, n - 1)) * (s.length - 1)))]!.t0 - 0.05 : b.start));
        // the last line stays until the author signs, and beyond if they do not share the same place
        const free = !signed || block!.rect.y > set.signatureY + 70 || block!.rect.y + block!.rect.h < set.signatureY - 70;
        const to = last ? (free ? tl.duration + 1 : signed.in + 0.05) : Math.min(b.until - 0.12, b.end + 1.35);
        return { from: b.start - 0.1, to, block: block!, times };
      });

    const sig = reel.signature;
    if (!sig || !tl.signature || signImage) return;
    const name = (sig.name ?? '').replace(/[*~|]/g, '');
    const byHand = sig.hand !== false && [...name].every(canWrite);
    if (byHand) {
      const size = Math.min(158, 158 * (430 / penWidth(name, 'elegant', 158)));
      const plan = writeOut(name, { hand: 'elegant', size, width: 2000, seed: hashString(name) % 997, steady: 0.4 });
      this.pen = { plan, x: this.cx - plan.width / 2, y: set.signatureY + size * 0.20, k: plan.duration / SIGN_SECONDS, weight: size * 0.043 };
    }
    const lines = [
      ...(byHand ? [] : [{ beat: -1, text: name, face: { font: 'ibarra' as const, weight: 600, tracking: 0.01 }, scale: 1, align: 'center' as const, maxLines: 1 }]),
      // book titles are set in italics
      ...(sig.work ? [{ beat: -2, text: sig.work.replace(/[*~|]/g, ''), face: { font: 'ibarra' as const, weight: 500, italic: true }, scale: 0.86, align: 'center' as const, maxLines: 1, before: 0.12 }] : []),
    ];
    if (lines.length) this.typeset = setStack(lines, { x: this.cx - (SAFE.w - 80) / 2, y: set.signatureY + (byHand ? 34 : -70), w: SAFE.w - 80, h: byHand ? 80 : 140 }, { min: 34, max: 54, valign: 'middle' });
  }

  /** Returns true when the canvas changed and has to be uploaded again. */
  draw(t: number): boolean {
    const { ctx, scale, tl, set } = this;
    const sub = this.subs.find((s) => t >= s.from && t < s.to);
    const shows = tl.signature && (this.signImage || !set.signsItself);
    const since = shows ? t - tl.signature!.in : -1;
    const leave = tl.loop && tl.signature ? 1 - smoothstep(tl.signature.out - 0.35, tl.signature.out, t) : 1;
    const fade = since > 0 ? leave * (this.pen ? 1 : smoothstep(0, 0.8, since)) : 0;
    const words = sub ? sub.times.map((x) => smoothstep(x, x + 0.1, t) * (1 - smoothstep(sub.to - 0.2, sub.to, t))) : [];
    const key = `${sub ? sub.from : ''}|${words.map((w) => w.toFixed(2)).join()}|${fade.toFixed(3)}|${since > 0 ? Math.min(since, SIGN_SECONDS + 0.9).toFixed(3) : ''}`;
    if (key === this.lastKey) return false;
    this.lastKey = key;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    if (sub && set.subtitleInk === 'dark') this.words(sub.block, words, '#1b1613', 0, 0);
    else if (sub) this.words(sub.block, words, '#f6f1e4', 0.82, 16);
    if (fade > 0) this.sign(since, fade);
    ctx.globalAlpha = 1;
    ctx.shadowColor = 'transparent';
    return true;
  }

  private words(block: PlacedBlock, alpha: number[] | null, color: string, depth: number, blur: number): void {
    const { ctx, scale } = this;
    const shadow = this.bare ? 0 : depth;
    const k = ctx.globalAlpha;
    // twice: a tight edge that separates the letters and a wide one that calms the picture behind
    for (const [b, a] of [[blur * 2.2, shadow * 0.8], [blur * 0.4, shadow]] as const) {
      ctx.shadowColor = shadow ? `rgba(0,0,0,${a})` : 'transparent';
      ctx.shadowBlur = b * scale;
      ctx.shadowOffsetY = shadow ? 2 * scale : 0;
      for (const w of block.words) {
        const v = alpha ? alpha[w.index]! : 1;
        if (v <= 0) continue;
        ctx.globalAlpha = k * v;
        ctx.fillStyle = color;
        for (const r of w.runs) {
          applyFace(ctx, w.face, w.size, r.italic);
          ctx.fillText(r.text, r.x, w.y);
        }
      }
      if (!shadow) break;
    }
    ctx.globalAlpha = k;
  }

  private sign(since: number, fade: number): void {
    const { ctx, scale, set, cx } = this;
    const tone = set.signatureInk ?? 'light';
    const y = set.signatureY;
    if (set.signaturePaper && !this.bare) {
      // a slip of paper under the autograph when the picture is busy
      const w = (this.pen ? this.pen.plan.width : 430) / 2 + 54;
      ctx.save();
      ctx.globalAlpha = fade * smoothstep(-0.25, 0.2, since);
      ctx.translate(cx, y);
      ctx.rotate(-0.018);
      ctx.shadowColor = 'rgba(20,14,8,.42)';
      ctx.shadowBlur = 20 * scale;
      ctx.shadowOffsetY = 7 * scale;
      ctx.fillStyle = '#efe6d2';
      ctx.fillRect(-w, -66, w * 2, 136);
      ctx.restore();
    }
    ctx.globalAlpha = fade * 0.96;
    ctx.shadowOffsetY = 0;
    if (this.signImage) {
      const h = 140;
      const w = (this.signImage.naturalWidth / this.signImage.naturalHeight) * h;
      const k = Math.min(1, 620 / w);
      ctx.drawImage(this.signImage, cx - (w * k) / 2, y - (h * k) / 2, w * k, h * k);
      return;
    }
    if (this.pen) {
      const { plan, x, y: py, k, weight } = this.pen;
      if (tone === 'light' && !this.bare) {
        ctx.shadowColor = 'rgba(0,0,0,.75)';
        ctx.shadowBlur = 14 * scale;
      }
      ctx.strokeStyle = INK[tone];
      drawPen(ctx, plan, since * k, { x, y: py, weight, nib: 0.7 });
      ctx.shadowColor = 'transparent';
    }
    if (this.typeset.length) {
      ctx.globalAlpha = fade * (this.pen ? smoothstep(SIGN_SECONDS, SIGN_SECONDS + 0.8, since) : 1);
      for (const b of this.typeset) this.words(b, null, INK[tone], tone === 'light' ? 0.6 : 0, 14);
    }
  }
}
