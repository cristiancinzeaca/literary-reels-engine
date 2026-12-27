import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { validateAssets } from '../assets/library.ts';
import { readStories } from '../core/story.ts';
import { summarise } from '../qa/types.ts';
import { doctor } from './machine.ts';
import { planReel, produce, type Job, type Shop } from './produce.ts';
import { EXIT, lines, log, print } from './shell.ts';

type Step = { step: string; ok: boolean; message: string; seconds: number };

/** The minimum that proves an installation: every part is used once and a real, small film comes out. */
export const smoke = async (shop: Shop, browser: string | null): Promise<number> => {
  const steps: Step[] = [];
  const step = async (name: string, f: () => Promise<string>) => {
    const t = Date.now();
    try {
      steps.push({ step: name, ok: true, message: await f(), seconds: 0 });
    } catch (e) {
      steps.push({ step: name, ok: false, message: (e as Error).message.split('\n').slice(0, 4).join(' '), seconds: 0 });
    }
    const s = steps.at(-1)!;
    s.seconds = Math.round((Date.now() - t) / 100) / 10;
    log(`${s.ok ? 'ok  ' : 'FAIL'} ${name}: ${s.message} (${s.seconds} s)`);
  };
  const job = (file: string): Job[] => {
    const r = readStories(JSON.parse(readFileSync(file, 'utf8')));
    if (!r.ok) throw new Error(`${path.basename(file)}: ${r.issues.join('; ')}`);
    return r.stories.map((story) => ({ story, base: path.dirname(file), source: file }));
  };
  const examples = path.join(shop.root, 'examples');

  await step('computer', async () => {
    const r = summarise(await doctor(shop.root, shop.brand, browser, true));
    const bad = r.checks.filter((c) => c.level === 'fail');
    if (bad.length) throw new Error(bad.map((c) => `${c.id}: ${c.message}`).join('; '));
    const soft = r.checks.filter((c) => c.level === 'warn');
    return soft.length ? `usable, with notes: ${soft.map((c) => c.message).join('; ')}` : 'everything in place';
  });
  await step('library', async () => {
    const { assets, issues } = await validateAssets(shop.root);
    const bad = issues.filter((i) => i.level === 'fail');
    if (bad.length) throw new Error(bad.map((i) => `${i.file}: ${i.message}`).join('; '));
    return `${assets.length} files, readable and licensed`;
  });
  await step('stories', async () => {
    const files = readdirSync(examples).filter((f) => f.endsWith('.json') && !f.includes('metrics'));
    let n = 0;
    for (const f of files) for (const j of job(path.join(examples, f))) {
      const p = await planReel(j, shop, [], { voice: false });
      const bad = p.checks.filter((c) => c.level === 'fail');
      if (bad.length) throw new Error(`${j.story.id}: ${lines(bad).trim()}`);
      n++;
    }
    return `${n} example stories are valid`;
  });
  const voices = existsSync(path.join(shop.root, 'voices')) && readdirSync(path.join(shop.root, 'voices')).some((f) => f.endsWith('.onnx'));
  if (voices) await step('voice', async () => {
    const j = job(path.join(examples, 'narrated.json'))[0]!;
    const p = await planReel(j, shop, [], {});
    const words = p.timeline.beats.reduce((s, b) => s + b.spoken.length, 0);
    if (!words) throw new Error('the voice said nothing');
    return `${words} words spoken and timed`;
  });
  try {
    await step('film', async () => {
      const j = job(path.join(examples, 'minimal.json'))[0]!;
      const r = await produce(j, shop, [], { force: false, draft: true, frames: true, voice: false, fresh: true, fix: true });
      if (!r.files || r.status === 'fail') throw new Error(r.error ?? r.technical.checks.filter((c) => c.level === 'fail').map((c) => `${c.id}: ${c.message}`).join('; '));
      return `${path.relative(shop.root, r.files.video)}, ${r.seconds} s of film in ${r.tookSeconds} s, ${r.technical.checks.length} checks`;
    });
  } finally {
    await shop.stage.close();
  }
  const ok = steps.every((s) => s.ok);
  print({ ok, steps }, ok ? 'the installation works' : 'something is missing: see docs/TROUBLESHOOTING.md');
  return ok ? EXIT.ok : EXIT.usage;
};
