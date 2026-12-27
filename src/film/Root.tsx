import { Composition, type CalculateMetadataFunction } from 'remotion';
import brandJson from '../../config/brand.json';
import demos from '../../content/demos.json';
import { beatsOfReel } from '../core/beats.ts';
import { resolveReel } from '../core/resolve.ts';
import { BrandSchema, LIMITS } from '../core/schema.ts';
import { readStories, toReel } from '../core/story.ts';
import { buildTimeline } from '../core/timeline.ts';
import { Reel, type ReelProps } from './Reel.tsx';

/** Studio preview: the demo stories, timed for reading. The real voice only speaks in `npm run render`. */
const previews = (): ReelProps[] => {
  const brand = BrandSchema.parse(brandJson);
  const read = readStories(demos);
  if (!read.ok) throw new Error(`content/demos.json: ${read.issues.join('; ')}`);
  return read.stories.map((s) => {
    const reel = resolveReel(toReel(s), brand);
    const beats = beatsOfReel(reel);
    const takes = beats.map((b) => {
      const words = (b.say ?? '').split(/\s+/).filter(Boolean);
      return b.text || !words.length ? null : { duration: 0.42 * words.length, words: words.map((text, i) => ({ text, t0: i * 0.42, t1: i * 0.42 + 0.36 })) };
    });
    // library pictures live in one folder, so the Studio can name them without looking at the disk
    const pictures = Object.fromEntries(beats.flatMap((b) => (b.image?.startsWith('asset:') ? [[b.image, { src: `backgrounds/${b.image.slice(6)}.jpg`, depth: `backgrounds/${b.image.slice(6)}.depth.png`, w: 1296, h: 2304 }]] : [])));
    return { reel, timeline: buildTimeline(reel, { takes, seed: reel.seed }), pictures };
  });
};

const metadata: CalculateMetadataFunction<ReelProps> = ({ props }) => ({
  durationInFrames: props.timeline.frames,
  fps: props.timeline.fps,
  width: LIMITS.width,
  height: LIMITS.height,
});

export const Root: React.FC = () => {
  const list = previews();
  return (
    <>
      <Composition id="reel" component={Reel} width={1080} height={1920} fps={30} durationInFrames={360} defaultProps={list[0]!} calculateMetadata={metadata} />
      {list.map((p) => (
        <Composition key={p.reel.id} id={p.reel.id} component={Reel} width={1080} height={1920} fps={30} durationInFrames={p.timeline.frames} defaultProps={p} calculateMetadata={metadata} />
      ))}
    </>
  );
};
