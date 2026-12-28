/* docs/templates.jpg: one frame of each template, from content/gallery.json. npx tsx tools/sheet.ts [ids] */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { log, loadJobs, openShop, positionals, ROOT } from '../src/cli/shell.ts';
import { planReel } from '../src/cli/produce.ts';
import { momentsOf } from '../src/qa/visual.ts';
import { ffmpeg } from '../src/render/ffmpeg.ts';

const shop = openShop();
const jobs = loadJobs([path.join(ROOT, 'content/gallery.json')]).filter((j) => !positionals.length || positionals.includes(j.story.template!));
const dir = path.join(ROOT, '.cache/work/sheet');
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const cells: string[] = [];
for (const j of jobs) {
  const { reel, timeline: tl } = await planReel(j, shop, [], { voice: false });
  const moments = momentsOf(tl, reel.template);
  // the last line before the turn: the set is in full action and nothing is given away
  const best = tl.beats.length - 2;
  const at = reel.template === 'match' ? moments[0]! : (moments[best] ?? tl.beats[best]!.end);
  const [png] = await shop.stage.stills(reel, tl, [at], { scale: 0.36 });
  const f = path.join(dir, `${String(cells.length).padStart(2, '0')}.png`);
  writeFileSync(f, png!);
  cells.push(f);
  log(j.story.template!);
}
await shop.stage.close();
const cols = 8;
await ffmpeg(['-y', '-v', 'error', '-framerate', '1', '-i', path.join(dir, '%02d.png'), '-vf', `scale=300:-2:flags=lanczos,tile=${cols}x${Math.ceil(cells.length / cols)}:padding=8:margin=8:color=0x161412`, '-frames:v', '1', '-q:v', '3', path.join(ROOT, 'docs/templates.jpg')]);
console.log('docs/templates.jpg');
process.exit(0);
