import type { Beat, Reel } from './schema.ts';

/** Every scene in order. Lives alone so that templates, plans and the timeline can share it without a cycle. */
export const beatsOfReel = (reel: Pick<Reel, 'hook' | 'body' | 'close'>): Beat[] => [reel.hook, ...reel.body, reel.close];

/** Pictures laid over the film are kept apart from those inside it. */
export const layerKey = (asset: string): string => `layer:${asset}`;
