/*
 * Every template with the shortest and with the longest story it admits: measured, and in a sheet to look at.
 * Run it after touching a set or the typography. npm run limits [-- ids]
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { lines, loadBrand, log, openShop, positionals, ROOT } from '../src/cli/shell.ts';
import { planReel } from '../src/cli/produce.ts';
import { TEMPLATES } from '../src/core/schema.ts';
import { StorySchema } from '../src/core/story.ts';
import { TEMPLATE_META } from '../src/core/templates.ts';
import { checkFrames, momentsOf } from '../src/qa/visual.ts';
import { ffmpeg } from '../src/render/ffmpeg.ts';

const WORDS = '¿Quién guardaba en el armario los relojes que ya no daban la hora y las llaves de casas donde no vive nadie desde aquel invierno'.split(' ');
/** As many words as fit in n characters, starting at a different one each time. */
const filler = (n: number, from: number): string => {
  let s = '';
  for (let i = from; s.length + WORDS[i % WORDS.length]!.length + 2 <= n; i++) s += (s ? ' ' : '') + WORDS[i % WORDS.length]!;
  s = s.replace(/^¿?(.)(.*)$/, (_, a: string, b: string) => a.toUpperCase() + b.replace(/¿/g, ''));
  return from % 3 ? `${s}.` : `¿${s}?`.slice(0, n);
};

const shop = openShop();
loadBrand();
const dir = path.join(ROOT, '.cache/work/limits');
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
let cells = 0;
let failed = 0;
for (const template of TEMPLATES.filter((t) => !positionals.length || positionals.includes(t))) {
  const m = TEMPLATE_META[template];
  const dash = template === 'cartoon' ? '—' : '';
  const picture = m.images === 'required' ? { image: template === 'engraving' ? 'asset:ink-bench' : 'asset:boat-dawn' } : {};
  const who = (i: number) => (template === 'chat' ? { from: i % 2 ? 'yo' : 'Mamá' } : {});
  const middle = m.limits.beats - 2;
  const texts = {
    short: ['¿Y tú?', 'Yo no.', '¿Quién?', 'Nadie más.'],
    long: [filler(m.limits.hook - dash.length, 0), ...Array.from({ length: middle }, (_, i) => filler(m.limits.body - dash.length, 4 + i * 5)), filler(m.limits.close - dash.length, 16)],
  };
  for (const [size, list] of Object.entries(texts)) {
    const scenes = list.map((t, i) => ({ text: dash + t, ...who(i), ...(i === 0 ? picture : {}) }));
    const story = StorySchema.parse({ id: `${template}-${size}`, theme: 'absurdity', emotion: 'surprise', template, narration: false, duration: { max: 90 }, hook: scenes[0], scenes: scenes.slice(1, -1), close: scenes.at(-1) });
    const plan = await planReel({ story, base: ROOT, source: '' }, shop, [], { voice: false });
    const { reel, timeline: tl } = plan;
    const checks = [...plan.checks, ...(await checkFrames(shop.stage, reel, tl))].filter((c) => c.id !== 'beats' && c.id !== 'spanish-punctuation');
    const bad = checks.some((c) => c.level === 'fail');
    failed += Number(bad);
    log(`${bad ? 'FAIL' : 'ok  '} ${template.padEnd(14)} ${size}, ${tl.duration.toFixed(1)} s${lines(checks) ? `\n${lines(checks)}` : ''}`);
    const at = [momentsOf(tl, template).at(-1)!, Math.min(tl.duration - (tl.loop ? 0.8 : 0.3), (tl.signature?.in ?? tl.duration) + 1.4)];
    for (const png of await shop.stage.stills(reel, tl, at, { scale: 0.36 })) writeFileSync(path.join(dir, `${String(cells++).padStart(3, '0')}.png`), png);
  }
}
await shop.stage.close();
mkdirSync(path.join(ROOT, 'out/preview'), { recursive: true });
await ffmpeg(['-y', '-v', 'error', '-framerate', '1', '-i', path.join(dir, '%03d.png'), '-vf', `scale=240:-2:flags=lanczos,tile=8x${Math.ceil(cells / 8)}:padding=6:margin=6:color=0x161412`, '-frames:v', '1', '-q:v', '3', path.join(ROOT, 'out/preview/limits.jpg')]);
log('last line and signature of each: out/preview/limits.jpg');
process.exit(failed ? 4 : 0);
