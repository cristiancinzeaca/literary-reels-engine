import { writeFileSync } from 'node:fs';
import path from 'node:path';
import type { ResolvedReel } from '../core/resolve.ts';
import { plainText, spokenText } from '../core/markup.ts';
import { toSrt, type Timeline } from '../core/timeline.ts';
import { ffmpeg } from './ffmpeg.ts';

export type Delivery = { video: string; cover: string; subtitles: string; post: string };

/** Joins picture and sound without re-encoding the picture, and writes everything needed to publish. */
export const deliver = async (reel: ResolvedReel, tl: Timeline, silentVideo: string, mix: string, outDir: string, name = reel.output): Promise<Delivery> => {
  const base = path.join(outDir, name);
  const video = `${base}.mp4`;
  const title = reel.title;
  const author = reel.signature && reel.signature.name ? reel.signature.name : '';
  await ffmpeg([
    '-v', 'error', '-i', silentVideo, '-i', mix, '-map', '0:v:0', '-map', '1:a:0',
    '-c:v', 'copy', '-c:a', 'aac', '-profile:a', 'aac_low', '-b:a', '192k', '-ar', '48000', '-ac', '2',
    '-metadata', `title=${title}`, ...(author ? ['-metadata', `artist=${author}`] : []), '-metadata:s:a:0', 'language=spa',
    // Meta rejects edit lists and wants the index at the front of the file
    '-use_editlist', '0', '-movflags', '+faststart', video,
  ]);
  const cover = `${base}.jpg`;
  const hook = tl.beats[0]!;
  const at = Math.min(hook.until - 0.5, Math.max(1.3, hook.write ? hook.start + hook.write + 0.2 : (hook.reveal.at(-1) ?? 1) + 0.55));
  await ffmpeg(['-v', 'error', '-ss', at.toFixed(2), '-i', video, '-frames:v', '1', '-q:v', '2', '-update', '1', cover]);
  const subtitles = `${base}.srt`;
  writeFileSync(subtitles, toSrt(tl));
  const post = `${base}.facebook.txt`;
  const caption = reel.post.caption || [reel.hook, ...reel.body, reel.close].filter((b) => b.text || b.say).map((b) => (b.text ? spokenText(b.text) || plainText(b.text) : `—${b.say}`)).join('\n');
  const tags = reel.post.hashtags.map((h) => `#${h.replace(/^#/, '')}`).join(' ');
  writeFileSync(post, `${caption}${tags ? `\n\n${tags}` : ''}\n`);
  return { video, cover, subtitles, post };
};
