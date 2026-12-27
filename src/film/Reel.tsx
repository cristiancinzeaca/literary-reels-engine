import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AbsoluteFill, continueRender, delayRender, staticFile, useCurrentFrame } from 'remotion';
import type { ResolvedReel } from '../core/resolve.ts';
import type { Timeline } from '../core/timeline.ts';
import { FilmEngine } from './engine.ts';
import type { PictureSource } from './gl/pipeline.ts';
import { SETS } from './sets/index.ts';
import { loadFonts } from './type/fonts.ts';

export type ReelProps = {
  reel: ResolvedReel;
  timeline: Timeline;
  /** Internal render scale of the canvas (drafts use 0.5). */
  scale?: number;
  /** Pictures named by the scenes, already resolved to files inside assets/. */
  pictures?: Record<string, { src: string; depth: string | null; w: number; h: number; use?: { blend?: string; motion?: string; amount?: number } }>;
  /** QA mode: draws only words. Maps each frame to the one line it should show (-1 = the signature). */
  mask?: Record<number, number> | null;
};

const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => fail(new Error(`cannot load assets/${src}`));
    img.src = staticFile(src);
  });

/** The whole film is one canvas, redrawn from the frame number: no state, no timers. */
export const Reel: React.FC<ReelProps> = ({ reel, timeline, scale = 1, mask = null, pictures }) => {
  const frame = useCurrentFrame();
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<FilmEngine | null>(null);
  const [handle] = useState(() => delayRender('building the set', { timeoutInMilliseconds: 120000 }));
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const released = useRef(false);

  useEffect(() => {
    let alive = true;
    const module = SETS[reel.template];
    const image = reel.signature && reel.signature.image ? loadImage(reel.signature.image) : Promise.resolve(null);
    const load = Promise.all(
      Object.entries(pictures ?? {}).map(async ([ref, p]): Promise<[string, PictureSource]> => {
        const [color, depth] = await Promise.all([loadImage(p.src), p.depth ? loadImage(p.depth) : null]);
        return [ref, { color, depth, w: color.naturalWidth, h: color.naturalHeight, use: p.use }];
      }),
    );
    Promise.all([loadFonts(['ibarra', ...module.fonts]), image, load])
      .then(([, signImage, list]) => {
        if (!alive || !canvas.current) return;
        engine.current = new FilmEngine(canvas.current, module, reel, timeline, { scale, mask, signImage, pictures: new Map(list) });
        setReady(true);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e : new Error(String(e))));
    return () => {
      alive = false;
    };
  }, [reel, timeline, scale, mask, pictures]);

  useLayoutEffect(() => {
    if (!ready || !engine.current) return;
    engine.current.draw(frame);
    if (!released.current) {
      released.current = true;
      continueRender(handle);
    }
  }, [frame, ready, handle]);

  if (error) throw error;
  return (
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      <canvas ref={canvas} width={Math.round(1080 * scale)} height={Math.round(1920 * scale)} style={{ width: 1080, height: 1920 }} />
    </AbsoluteFill>
  );
};
