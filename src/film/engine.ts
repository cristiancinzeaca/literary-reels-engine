import { noise1, smoothstep } from '../core/math.ts';
import type { ResolvedReel } from '../core/resolve.ts';
import type { Timeline } from '../core/timeline.ts';
import { layerKey } from '../core/beats.ts';
import { BLENDS, MOTIONS } from '../core/schema.ts';
import { Pipeline, type PictureSource, type Uniforms, type Veil } from './gl/pipeline.ts';
import { Overlay } from './overlay.ts';
import type { SetFrame, SetInstance, SetModule } from './sets/types.ts';
import { isolateBeat } from './type/layout.ts';

/** Drives one set: paints its words, feeds the shader and prints the frame. Stateless between frames. */
export class FilmEngine {
  private pipe: Pipeline;
  private set: SetInstance;
  private overlay: Overlay;
  private text: HTMLCanvasElement;
  private aux: HTMLCanvasElement;
  private textKey: string | null = null;
  private auxKey: string | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    module: SetModule,
    private reel: ResolvedReel,
    private tl: Timeline,
    private opts: { scale: number; mask: Record<number, number> | null; signImage: HTMLImageElement | null; pictures: Map<string, PictureSource> },
  ) {
    this.set = module.build({ reel, tl, seed: reel.seed, pictures: opts.pictures });
    const veils = reel.layers.map((l): Veil => {
      const ref = layerKey(l.asset);
      const p = opts.pictures.get(ref)!;
      const name = <T extends string>(all: readonly T[], v: string | undefined, other: T) => Math.max(0, all.indexOf((v ?? other) as T));
      return {
        ref,
        a: [l.amount ?? p.use?.amount ?? 0.6, name(BLENDS, l.blend ?? p.use?.blend, 'screen'), name(MOTIONS, l.motion ?? p.use?.motion, 'still'), p.w / p.h],
        b: [...(l.place ?? [0, 0, 0]), (l.turn * Math.PI) / 180] as [number, number, number, number],
      };
    });
    this.pipe = new Pipeline(canvas, { scale: opts.scale, scene: this.set.scene, pre: this.set.pre, seed: reel.seed, pictures: opts.pictures, veils });
    this.overlay = new Overlay(reel, tl, this.set, opts.scale, opts.signImage, opts.mask !== null);
    this.text = document.createElement('canvas');
    this.aux = document.createElement('canvas');
    [this.text.width, this.text.height] = this.set.textSize ?? [1080, 1920];
    [this.aux.width, this.aux.height] = this.set.auxSize ?? [540, 960];
  }

  private prepare(f: SetFrame): void {
    if (f.paintText && f.textKey !== this.textKey) {
      this.paint(this.text, f.paintText);
      this.pipe.uploadText(this.text);
      this.textKey = f.textKey ?? null;
    }
    if (f.paintAux && f.auxKey !== this.auxKey) {
      this.paint(this.aux, f.paintAux);
      this.pipe.uploadAux(this.aux);
      this.auxKey = f.auxKey ?? null;
    }
  }

  private paint(c: HTMLCanvasElement, fn: (ctx: CanvasRenderingContext2D) => void): void {
    const ctx = c.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(c.width / 1080, 0, 0, c.height / 1920, 0, 0);
    fn(ctx);
  }

  draw(frame: number): void {
    const { tl, set } = this;
    const t = frame / tl.fps;
    const base = (time: number): Uniforms => ({
      uT: time,
      uDur: tl.duration,
      uSeed: this.reel.seed % 9973,
      uMask: this.opts.mask ? 1 : 0,
      uPress: (set.ink === 'dark' ? -1 : 1) * ((set.press ?? 0) + 0.6 * this.reel.boost),
    });
    if (this.opts.mask) {
      isolateBeat(this.opts.mask[frame] ?? null);
      this.textKey = null;
    }
    const now = set.frame(t);
    this.prepare(now);
    if (this.overlay.draw(t)) this.pipe.uploadOverlay(this.overlay.canvas);

    const k = tl.loop ? smoothstep(tl.duration - tl.loopBlend, tl.duration, t) : 0;
    const before = k > 0 ? set.frame(t - tl.duration) : null;
    const s = set.stock;
    const wob = (seed: number) => noise1(frame * 0.37, seed) * 0.7 + noise1(frame * 1.7, seed + 5) * 0.3;
    this.pipe.render({
      base: base(t),
      first: now,
      second: before ? { base: base(t - tl.duration), state: before, mix: k, prepare: () => this.prepare(before) } : undefined,
      stock: { ...s, exposure: s.exposure * (1 + s.flicker * wob(3)) },
      frame,
      weave: this.opts.mask ? [0, 0] : [s.weave * wob(1), s.weave * wob(2)],
      fade: now.fade ?? 1,
      overlay: 1,
      raw: this.opts.mask !== null,
      clock: [t, tl.duration],
    });
  }
}
