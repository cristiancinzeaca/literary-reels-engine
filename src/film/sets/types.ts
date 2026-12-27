import type { ResolvedReel } from '../../core/resolve.ts';
import type { Timeline } from '../../core/timeline.ts';
import type { FilmStock, PictureSource, SceneState } from '../gl/pipeline.ts';
import type { FontKey } from '../type/fonts.ts';

/** Meta's safe area for reels: 14 % top, 35 % bottom, 6 % each side must stay clear of essentials. */
export const SAFE = { x: 65, y: 269, w: 950, h: 979, right: 1015, bottom: 1248 } as const;

export type SetContext = { reel: ResolvedReel; tl: Timeline; seed: number; pictures: Map<string, PictureSource> };

export type SetFrame = SceneState & {
  /** Repaint the word texture only when this key changes. */
  textKey?: string;
  paintText?: (ctx: CanvasRenderingContext2D) => void;
  auxKey?: string;
  paintAux?: (ctx: CanvasRenderingContext2D) => void;
  /** Multiplies the whole print; used for cuts to black. */
  fade?: number;
};

export type SetInstance = {
  scene: string;
  pre?: { source: string; scale: number };
  stock: FilmStock;
  textSize?: readonly [number, number];
  auxSize?: readonly [number, number];
  /** Whether the words are lighter (default) or darker than what is behind them, and how hard they are pressed: 1 = twice as light or dark. */
  ink?: 'light' | 'dark';
  press?: number;
  /** Vertical centre of the signature in design pixels. Must sit inside SAFE. */
  signatureY: number;
  /** Horizontal centre of the signature; the middle of the frame when left out. */
  signatureX?: number;
  /** ink = dark signature for light sets */
  signatureInk?: 'light' | 'dark' | 'blue';
  subtitleY?: number;
  /** Left edge and width available to the subtitles, when something bright stands in the middle. */
  subtitleBox?: { x: number; w: number };
  /** dark = subtitles fall on something pale */
  subtitleInk?: 'light' | 'dark';
  /** The signature falls on a busy picture: give it a strip of paper to stand on. */
  signaturePaper?: boolean;
  /** The set prints the author's name itself (unless a signature image is configured). */
  signsItself?: boolean;
  frame: (t: number) => SetFrame;
};

export type SetModule = { fonts: readonly FontKey[]; build: (ctx: SetContext) => SetInstance };
