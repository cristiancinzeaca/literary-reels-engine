
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { addAsset, AssetError, KINDS, listAssets, validateAssets, type AssetKind } from '../assets/library.ts';
import { MOOD_NOTES } from '../audio/score.ts';
import { AMBIENCES, CAMERAS, EMOTIONS, LIMITS, MOODS, STYLES, TEMPLATES, THEMES, TRANSITIONS, type TemplateId } from '../core/schema.ts';
import { explain } from '../core/story.ts';
import { FOLEY_IDS, TEMPLATE_META, THEME_PLAN } from '../core/templates.ts';
import { storyJsonSchema } from '../core/json-schema.ts';
import { planCalendar } from '../editorial/calendar.ts';
import { importMetrics, day, parseNumber } from '../editorial/import.ts';
import { ledgerPath, readLedger, remember, usedTemplates, writeLedger } from '../editorial/ledger.ts';
import { recommend } from '../editorial/recommend.ts';
import { checkFile } from '../qa/file.ts';
import { summarise, type Check, type Level } from '../qa/types.ts';
import { deliveredWith, editorialChecks } from './editorial-checks.ts';
import { exportPosts, readIndex, storyHash, updateIndex } from './catalog.ts';
import { doctor, findBrowser, setup } from './machine.ts';
import { audition, planReel, produce, storyboard, type Job, type Result } from './produce.ts';
import { command, EXIT, fail, flag, here, inputs, lines, loadBrand, loadJobs, log, mark, openShop, print, ROOT, show } from './shell.ts';
import { smoke } from './smoke.ts';

const HELP = `Literary Reels: short literary films in Spanish, from JSON to finished, checked MP4.

  npm run <command> -- <options>     or     npx reels <command> <options>

  Make
    render       --input story.json                  one story (or a file with several)
    batch        --input weekly-calendar.json        many; films already finished are skipped
    retry                                            again, everything that was rejected or failed
    validate     --input story.json                  format, texts, pictures, timing. Draws nothing
    preview      --input story.json [--video]        contact sheet in seconds; --video = half-size film
    listen       --input story.json [--mix]          WAV of the voice, or of the whole sound
    new          --template id [--theme x --id y]    prints a story skeleton
  Choose
    templates    [--theme x | --template id]         the ${TEMPLATES.length} templates, their limits and options
    assets       [--kind background] [--check]       pictures, sounds, music, textures; --check validates them
    assets:add   --file f --kind k --source s --license l [--id --author --url --tags a,b --depth f]
    schema                                           JSON Schema of the format
  Check and publish
    qa           out/ready/x/x.mp4                   checks finished files
    review       --id x --verdict approved|rejected [--by who] [--notes text]
    export       [--format csv|json|md] [--out f]    descriptions, hashtags and files, ready to publish
    publish      --id x --post-id 123 [--url u] [--date 2027-01-31] [--platform facebook]
  Learn
    stats        --input metrics.csv [--date d] [--map "Column=views"] [--followers n]   imports Meta's numbers (CSV or JSON)
    recommend                                        what works, only when there is enough evidence
    calendar     --from 2027-01-04 --days 7 [--per-day 1]                what to write next
    history      [--last 20]
  Computer
    setup, doctor, smoke

  Making films:  --template id   --only id,id   --out dir   --draft   --no-voice   --fresh   --force   --no-fix
                 --skip-frame-checks   --gl angle|swangle|egl   --browser path   --concurrency n
  Everywhere:    --json   one JSON object on stdout (progress goes to stderr). With npm use: npm run -s <command>
  Exit codes:    0 done · 1 usage or computer · 2 invalid story or missing asset · 3 film failed · 4 quality not met`;

const need = (value: string | undefined, name: string): string => value ?? fail(EXIT.usage, `--${name} is missing`);
const oneOf = <T extends string>(value: string, list: readonly T[], name: string): T => ((list as readonly string[]).includes(value) ? (value as T) : fail(EXIT.usage, `unknown ${name} "${value}"`, { hint: `choose one of: ${list.join(', ')}` }));
const voice = () => !flag['no-voice'];
const template = () => (flag.template ? oneOf(flag.template, TEMPLATES, 'template') : undefined);

/** What to mend first: this copy of the project, then what the story asks for and does not exist, then the story. */
const codeOf = (all: { status: Level; checks: Check[] }[]): number => {
  const failed = (...ids: string[]): boolean => all.some((r) => r.checks.some((c) => c.level === 'fail' && ids.includes(c.id)));
  return failed('fonts') ? EXIT.usage : failed('assets', 'image-missing', 'sound') ? EXIT.input : all.some((r) => r.status === 'fail') ? EXIT.quality : EXIT.ok;
};

const report = (results: Result[], extra: Record<string, unknown> = {}): number => {
  const crashed = results.some((r) => !r.files && r.technical.checks.some((c) => c.id === 'render'));
  const code = crashed ? EXIT.render : codeOf(results.map((r) => ({ status: r.status, checks: r.technical.checks })));
  const text = results.map((r) => {
    const where = r.files ? `  ${show(r.files.video)}` : `  not made: ${r.error}`;
    const label = r.files && r.aiLabel?.needed ? `\n   note publish with the AI label on: ${r.aiLabel.why}` : '';
    const fixed = r.corrections.length ? `\n   fixed ${r.corrections.map((c) => `${c.check}: ${c.change}`).join('; ')}` : '';
    const issues = lines(r.technical.checks);
    return `${mark[r.status]} ${r.id}${where}  (${r.tookSeconds} s)${label}${fixed}${issues ? `\n${issues}` : ''}`;
  }).join('\n');
  print({ ok: code === EXIT.ok, code, films: results, ...extra }, text);
  return code;
};

/** Files of the project are remembered by their place inside it, so that the folder can be moved. */
const portable = (f: string): string => (f.startsWith(ROOT + path.sep) ? path.relative(ROOT, f).split(path.sep).join('/') : f);

/** Shared by render, batch and retry. Results are written after every film: a stopped batch can continue. */
const make = async (jobs: Job[], o: { skipDone: boolean }): Promise<number> => {
  const shop = openShop();
  const ledger = readLedger(ROOT);
  const ids = jobs.map((j) => j.story.id);
  const used = usedTemplates(ledger, ids);
  const delivered = deliveredWith(ROOT);
  const results: Result[] = [];
  const skipped: string[] = [];
  const official = !flag.draft && !flag.out;
  try {
    if (o.skipDone) await shop.stage.ready();
    for (const [i, job] of jobs.entries()) {
      const id = job.story.id;
      const hash = storyHash(job.story, shop.brand, shop.stage.hash);
      const known = readIndex(shop.out).films.find((f) => f.id === id);
      if (o.skipDone && !flag.fresh && known && known.status !== 'fail' && known.hash === hash && known.files && existsSync(path.resolve(shop.out, known.files.video))) {
        log(`[${id}] already done`);
        skipped.push(id);
        if (known.template) used.push(known.template);
        continue;
      }
      if (jobs.length > 1) log(`--- ${i + 1} of ${jobs.length}: ${id}`);
      let r: Result;
      try {
        r = await produce(job, shop, used, { force: flag.force!, draft: flag.draft!, frames: !flag['skip-frame-checks'], voice: voice(), fresh: flag.fresh!, template: template(), fix: !flag['no-fix'] }, editorialChecks(job.story, jobs.map((j) => j.story), ledger, used, delivered));
      } catch (e) {
        const message = (e as Error).message.split('\n').slice(0, 6).join('\n');
        log(`[${id}] ${message}`);
        r = { id, title: job.story.title ?? id, template: job.story.template ?? null, theme: job.story.theme, status: 'fail', seconds: null, loop: false, narrated: false, music: null, files: null, aiLabel: null, corrections: [], artistic: { judgedBy: null, note: '', questions: [] }, tookSeconds: 0, error: message, technical: summarise([{ id: 'render', level: 'fail', message }]) };
      }
      results.push(r);
      updateIndex(shop.out, r, { hash, source: portable(job.source), date: job.story.date });
      if (official && r.files && r.template) {
        const l = readLedger(ROOT);
        remember(l, { id, title: r.title, theme: job.story.theme, emotion: job.story.emotion, style: job.story.style, template: r.template, lines: storyLines(job), seconds: r.seconds!, narrated: r.narrated, music: r.music, status: r.status === 'fail' ? 'rejected' : 'ready', renderedAt: new Date().toISOString(), planned: job.story.date, description: job.story.facebook?.description ?? '', hashtags: job.story.facebook?.hashtags ?? [] });
        writeLedger(ROOT, l);
      }
    }
  } finally {
    await shop.stage.close();
  }
  return report(results, { skipped, index: path.join(shop.out, 'index.json') });
};

const storyLines = (job: Job): string[] => {
  const s = job.story;
  return [s.hook, ...s.scenes, ...(s.close ? [s.close] : [])].flatMap((x) => [x.text, typeof x.narration === 'string' ? x.narration : '']).map((x) => x.replace(/[*~|]/g, '').trim()).filter(Boolean);
};

const commands: Record<string, () => Promise<number>> = {
  render: () => make(loadJobs(), { skipDone: false }),
  batch: () => make(loadJobs(), { skipDone: true }),

  async retry() {
    const out = flag.out ? here(flag.out) : path.join(ROOT, 'out');
    const failed = readIndex(out).films.filter((f) => f.status === 'fail').map((f) => ({ ...f, source: f.source && path.resolve(ROOT, f.source) }));
    if (inputs().length) return make(loadJobs().filter((j) => failed.some((f) => f.id === j.story.id)), { skipDone: false });
    const lost = failed.filter((f) => !f.source || !existsSync(f.source));
    const jobs = [...new Set(failed.filter((f) => !lost.includes(f)).map((f) => f.source))].flatMap((src) => loadJobs([src]).filter((j) => failed.some((f) => f.id === j.story.id)));
    for (const l of lost) log(`[${l.id}] its JSON is no longer at ${l.source}; use --input`);
    if (!jobs.length) {
      print({ ok: true, films: [] }, 'nothing to retry');
      return EXIT.ok;
    }
    return make(jobs, { skipDone: false });
  },

  async validate() {
    const jobs = loadJobs();
    const shop = openShop();
    const ledger = readLedger(ROOT);
    const used = usedTemplates(ledger, jobs.map((j) => j.story.id));
    const delivered = deliveredWith(ROOT);
    const out = [];
    for (const job of jobs) {
      const extra = editorialChecks(job.story, jobs.map((j) => j.story), ledger, used, delivered);
      try {
        const p = await planReel(job, shop, used, { voice: voice(), template: template() });
        used.push(p.reel.template);
        const technical = summarise([...extra, ...p.checks]);
        out.push({ id: job.story.id, status: technical.status, template: p.reel.template, seconds: Math.round(p.timeline.duration * 100) / 100, loop: p.timeline.loop, voice: p.reel.narrator, music: p.reel.music ? (p.reel.music.file ?? p.reel.music.mood) : null, scenes: p.timeline.beats.map((b) => ({ at: Math.round(b.start * 100) / 100, text: b.text, heard: b.say })), checks: technical.checks });
      } catch (e) {
        out.push({ id: job.story.id, status: 'fail' as const, checks: [...extra, { id: 'plan', level: 'fail' as const, message: (e as Error).message, hint: (e as { hint?: string }).hint }] });
      }
    }
    const code = codeOf(out);
    print({ ok: code === EXIT.ok, code, stories: out }, out.map((r) => `${mark[r.status]} ${r.id}${'template' in r ? `  ${r.template}, ${r.seconds} s, ${r.voice ? `voice ${r.voice}` : 'no voice'}, ${r.music ?? 'no music'}${r.loop ? ', loop' : ''}\n${r.scenes!.map((l) => `   ${l.at.toFixed(1).padStart(5)}  ${l.text || (l.heard ? `(heard) ${l.heard}` : '…')}`).join('\n')}` : ''}${lines(r.checks) ? `\n${lines(r.checks)}` : ''}`).join('\n'));
    return code;
  },

  async preview() {
    const jobs = loadJobs();
    const shop = openShop(flag.out ? here(flag.out) : path.join(ROOT, 'out/preview'));
    const used: TemplateId[] = [];
    if (flag.video) {
      const results: Result[] = [];
      try {
        for (const job of jobs) results.push(await produce(job, shop, used, { force: true, draft: true, frames: false, voice: voice(), fresh: flag.fresh!, template: template(), fix: false }));
      } finally {
        await shop.stage.close();
      }
      return report(results);
    }
    const out = [];
    try {
      for (const job of jobs) {
        const p = await planReel(job, shop, used, { voice: voice(), template: template() });
        used.push(p.reel.template);
        const s = await storyboard(p, shop, path.join(shop.out, `${job.story.id}.jpg`));
        log(`[${job.story.id}] ${show(s.file)}`);
        out.push({ id: job.story.id, template: p.reel.template, ...s });
      }
    } catch (e) {
      if (e instanceof AssetError) return fail(EXIT.input, e.message, { hint: e.hint });
      throw e;
    } finally {
      await shop.stage.close();
    }
    print({ ok: true, storyboards: out }, out.map((o) => show(o.file)).join('\n'));
    return EXIT.ok;
  },

  async listen() {
    const shop = openShop(flag.out ? here(flag.out) : path.join(ROOT, 'out/preview'));
    const out = [];
    for (const job of loadJobs()) {
      const p = await planReel(job, shop, [], { template: template() });
      const file = path.join(shop.out, `${job.story.id}.${flag.mix ? 'mix' : 'voice'}.wav`);
      await audition(p, shop, file, flag.mix!);
      out.push({ id: job.story.id, file });
    }
    print({ ok: true, sounds: out }, out.map((o) => show(o.file)).join('\n'));
    return EXIT.ok;
  },

  async qa() {
    const files = inputs().map(here);
    if (!files.length) return fail(EXIT.usage, 'name at least one MP4');
    const brand = loadBrand();
    const out = [];
    for (const f of files) {
      if (!existsSync(f)) return fail(EXIT.input, `${show(f)} does not exist`);
      const beside = f.replace(/\.mp4$/, '.story.json');
      const max = existsSync(beside) ? ((JSON.parse(readFileSync(beside, 'utf8')) as { duration?: { max?: number } }).duration?.max ?? LIMITS.maxSeconds) : LIMITS.maxSeconds;
      out.push({ file: f, ...summarise(await checkFile(f, { width: LIMITS.width, height: LIMITS.height, brand, maxSeconds: max })) });
    }
    const bad = out.some((o) => o.status === 'fail');
    print({ ok: !bad, files: out }, out.map((o) => `${mark[o.status]} ${path.basename(o.file)}\n${lines(o.checks, true)}`).join('\n'));
    return bad ? EXIT.quality : EXIT.ok;
  },

  async new() {
    const chosen = template();
    const theme = flag.theme ? oneOf(flag.theme, THEMES, 'theme') : chosen ? TEMPLATE_META[chosen].bestFor[0]! : 'nostalgia';
    const id = chosen ?? THEME_PLAN[theme].templates.find((t) => TEMPLATE_META[t].images !== 'required')!;
    const m = TEMPLATE_META[id];
    const image = m.images === 'required' ? { image: `asset:${listAssets(ROOT, 'background')[0]?.id ?? 'your-picture'}`, camera: 'push-in' } : {};
    const who = m.uses.includes('from') ? { from: id === 'chat' ? 'yo' : 'a' } : {};
    const scene = (text: string, more = {}) => (Object.keys({ ...who, ...more }).length ? { text, ...who, ...more } : text);
    // defaults are documented as text; numbers and lists go into the skeleton as what they are
    const value = (d: string): string | number | string[] => {
      try {
        return JSON.parse(d) as number | string[];
      } catch {
        return d;
      }
    };
    const options = Object.fromEntries(m.props.filter((p) => p.default !== '').map((p) => [p.key, value(p.default)]));
    process.stdout.write(`${JSON.stringify({
      id: flag.id ?? `${id}-1`, title: '', theme, emotion: [m.emotions[0]], style: m.styles[0], template: id,
      hook: scene(`(gancho: máx. ${m.limits.hook} caracteres, se lee en 2 segundos)`, image), scenes: [scene(`(máx. ${m.limits.body})`), scene(`(máx. ${m.limits.body})`)], close: scene(`(el giro: máx. ${m.limits.close})`),
      narration: m.narrated, audio: { music: THEME_PLAN[theme].moods[0] }, ...(Object.keys(options).length ? { options } : {}), facebook: { description: '', hashtags: [] },
    }, null, 2)}\n`);
    return EXIT.ok;
  },

  async templates() {
    const wanted = template();
    const theme = flag.theme ? oneOf(flag.theme, THEMES, 'theme') : undefined;
    const list = TEMPLATES.filter((t) => (!wanted || t === wanted) && (!theme || THEME_PLAN[theme].templates.includes(t) || TEMPLATE_META[t].bestFor.includes(theme))).map((t) => {
      const { cues: _c, pace: _p, props, ...rest } = TEMPLATE_META[t];
      return { ...rest, options: props };
    });
    print({ templates: list, themes: THEME_PLAN, emotions: EMOTIONS, styles: STYLES, moods: MOOD_NOTES, ambiences: AMBIENCES, transitions: TRANSITIONS, cameras: CAMERAS, sounds: FOLEY_IDS, limits: LIMITS, markup: { '*texto*': 'italic', '~~texto~~': 'struck out', '|': 'line break' } },
      `${list.map((t) => `${t.id}  (${t.title})${t.images === 'required' ? '  needs a picture' : ''}\n   ${t.device}\n   for ${t.bestFor.join(', ')}; up to ${t.limits.hook}/${t.limits.body}/${t.limits.close} characters${t.animations ? `\n   animation: ${t.animations.join(', ')}` : ''}${t.options.length ? `\n   options: ${t.options.map((p) => `${p.key} = ${p.type}`).join('; ')}` : ''}`).join('\n\n')}\n\nMusic: ${MOODS.join(', ')}\nAmbience: ${AMBIENCES.join(', ')}`);
    return EXIT.ok;
  },

  async assets() {
    const kind = flag.kind ? oneOf(flag.kind, KINDS, 'kind') : undefined;
    if (flag.check) {
      const { assets, issues } = await validateAssets(ROOT);
      const bad = issues.some((i) => i.level === 'fail');
      print({ ok: !bad, assets: assets.length, issues }, `${assets.length} files checked${issues.length ? `\n${issues.map((i) => `   ${mark[i.level]} ${i.file}: ${i.message}${i.hint ? `. ${i.hint}` : ''}`).join('\n')}` : ', every one with its source and licence'}`);
      return bad ? EXIT.input : EXIT.ok;
    }
    const list = listAssets(ROOT, kind);
    const made = !kind || kind === 'sound' ? FOLEY_IDS : [];
    print({ assets: list.map((a) => ({ ...a, use: `asset:${a.id}` })), synthesised: { sounds: made, moods: !kind || kind === 'music' ? MOODS : [], ambiences: !kind || kind === 'sound' ? AMBIENCES : [] } },
      `${list.map((a) => `${`asset:${a.id}`.padEnd(30)} ${a.kind.padEnd(12)} ${a.info ? a.info.license : 'no licence on record'}${a.info?.tags?.length ? `  [${a.info.tags.join(', ')}]` : ''}`).join('\n') || 'no files'}${made.length ? `\n\nSounds made by the engine, used by name:\n   ${made.join(', ')}` : ''}`);
    return EXIT.ok;
  },

  async 'assets:add'() {
    const a = addAsset(ROOT, { file: here(need(flag.file, 'file')), kind: oneOf(need(flag.kind, 'kind'), KINDS, 'kind') as AssetKind, id: flag.id, depth: flag.depth ? here(flag.depth) : undefined, info: { title: flag.title, source: need(flag.source, 'source'), author: flag.author, license: need(flag.license, 'license'), url: flag.url, tags: flag.tags?.split(',').map((t) => t.trim()).filter(Boolean) } });
    print({ ok: true, asset: a, use: `asset:${a.id}` }, `added: use it as "asset:${a.id}"`);
    return EXIT.ok;
  },

  async schema() {
    process.stdout.write(`${JSON.stringify(storyJsonSchema(), null, 2)}\n`);
    return EXIT.ok;
  },

  async review() {
    const id = need(flag.id, 'id');
    const verdict = oneOf(need(flag.verdict, 'verdict'), ['approved', 'rejected'] as const, 'verdict');
    const l = readLedger(ROOT);
    const film = l.films.find((f) => f.id === id) ?? fail(EXIT.input, `there is no film "${id}" in the history`);
    film.review = { verdict, by: flag.by ?? 'agent', notes: flag.notes ?? '', at: new Date().toISOString() };
    writeLedger(ROOT, l);
    print({ ok: true, id, review: film.review }, `${id}: ${verdict}`);
    return EXIT.ok;
  },

  async export() {
    const out = path.join(ROOT, 'out');
    const format = oneOf(flag.format ?? 'csv', ['csv', 'json', 'md'] as const, 'format');
    const { text, count } = exportPosts(out, readLedger(ROOT), format, flag.only?.split(','));
    if (!flag.out) {
      process.stdout.write(`${text}\n`);
      return EXIT.ok;
    }
    mkdirSync(path.dirname(here(flag.out)), { recursive: true });
    writeFileSync(here(flag.out), `${format === 'csv' ? '\uFEFF' : ''}${text}\n`);
    print({ ok: true, films: count, file: here(flag.out) }, `${count} ${count === 1 ? 'film' : 'films'} in ${show(here(flag.out))}`);
    return EXIT.ok;
  },

  async publish() {
    const id = need(flag.id, 'id');
    const l = readLedger(ROOT);
    const film = l.films.find((f) => f.id === id) ?? fail(EXIT.input, `there is no film "${id}" in the history`, { hint: 'render it first' });
    const date = day(flag.date) ?? (flag.date ? fail(EXIT.usage, 'write --date as 2027-01-31') : new Date().toISOString().slice(0, 10));
    const platform = oneOf(flag.platform ?? 'facebook', ['facebook', 'instagram', 'other'] as const, 'platform');
    if (!flag['post-id'] && !flag.url) return fail(EXIT.usage, 'give --post-id or --url: without them the statistics cannot find this film');
    film.publications = [...film.publications.filter((p) => !(p.platform === platform && (p.postId === flag['post-id'] || p.date === date))), { platform, date, postId: flag['post-id'], url: flag.url }];
    writeLedger(ROOT, l);
    print({ ok: true, id, publications: film.publications }, `${id}: published on ${platform}, ${date}`);
    return EXIT.ok;
  },

  async stats() {
    const files = inputs();
    if (!files.length && !flag.followers) return fail(EXIT.usage, 'which file? Use --input metrics.csv, or --followers 1520 for the size of the page');
    const l = readLedger(ROOT);
    const at = day(flag.date) ?? new Date().toISOString();
    if (flag.followers) {
      const count = parseNumber(flag.followers) ?? fail(EXIT.usage, '--followers needs a number');
      l.followers = [...l.followers.filter((x) => x.date !== at.slice(0, 10)), { date: at.slice(0, 10), count }].sort((a, b) => a.date.localeCompare(b.date));
    }
    const map = Object.fromEntries((flag.map ?? []).map((m) => m.split('=').map((x) => x.trim()) as [string, string]));
    const reports = files.map((f) => {
      const file = here(f);
      if (!existsSync(file)) return fail(EXIT.input, `${f} does not exist`);
      return { file: f, ...importMetrics(l, readFileSync(file, 'utf8'), { source: path.basename(f), capturedAt: at, json: /\.json$/i.test(f), map, platform: flag.platform === 'instagram' ? 'instagram' : flag.platform === 'facebook' ? 'facebook' : undefined }) };
    });
    writeLedger(ROOT, l);
    print({ ok: true, imports: reports, followers: l.followers.at(-1) ?? null }, [...(flag.followers ? [`followers on ${l.followers.at(-1)!.date}: ${l.followers.at(-1)!.count}`] : []), ...reports.map((r) => `${r.file}: ${r.matched.length} of ${r.rows} rows belong to our films\n   understood: ${Object.entries(r.columns).map(([a, b]) => `${a} → ${b}`).join(', ') || 'nothing'}\n   ignored: ${r.ignoredColumns.join(', ') || 'nothing'}${r.unmatched.length ? `\n   without a film: ${r.unmatched.slice(0, 12).join(', ')}` : ''}${r.notes.length ? `\n   ${r.notes.join('\n   ')}` : ''}`)].join('\n'));
    return EXIT.ok;
  },

  async recommend() {
    const a = recommend(readLedger(ROOT));
    print({ ok: true, ...a }, `${a.summary}${a.findings.length ? `\n\n${a.findings.map((f) => `   ${f.evidence.padEnd(8)} ${f.text}`).join('\n')}` : ''}\n\nNot tried enough yet:\n${a.explore.map((e) => `   ${e.theme} with ${e.template}  (${e.why})`).join('\n')}${a.basis.excluded.length ? `\n\nLeft out: ${a.basis.excluded.map((x) => `${x.id} (${x.why})`).join(', ')}` : ''}`);
    return EXIT.ok;
  },

  async calendar() {
    const from = day(need(flag.from, 'from')) ?? fail(EXIT.usage, 'write --from as 2027-01-04');
    const l = readLedger(ROOT);
    const days = Number(flag.days ?? 7), perDay = Number(flag['per-day'] ?? 1);
    if (!(days >= 1 && days <= 62 && perDay >= 1 && perDay <= 4)) return fail(EXIT.usage, '--days goes from 1 to 62 and --per-day from 1 to 4');
    const slots = planCalendar(l, { from, days, perDay, images: listAssets(ROOT, 'background').length > 0, advice: recommend(l) });
    const data = { from, days, slots, next: 'write one story per slot (npx reels new --template x --theme y), keep "date", put them in one file under "stories" and run: npm run batch -- --input that-file.json' };
    if (flag.out) writeFileSync(here(flag.out), `${JSON.stringify(data, null, 2)}\n`);
    print({ ok: true, ...data }, slots.map((s) => `${s.date}  ${s.theme.padEnd(15)} ${s.emotion.padEnd(15)} ${s.template.padEnd(14)} ${s.narrated ? 'voice ' : 'silent'} up to ${s.limits.hook}/${s.limits.body}/${s.limits.close}  ${s.why}`).join('\n'));
    return EXIT.ok;
  },

  async history() {
    const l = readLedger(ROOT);
    const n = Number(flag.last ?? 20);
    const films = [...l.films].sort((a, b) => b.renderedAt.localeCompare(a.renderedAt)).slice(0, n);
    print({ ok: true, file: ledgerPath(ROOT), total: l.films.length, films, followers: l.followers }, films.map((f) => {
      const m = f.metrics.at(-1);
      return `${f.renderedAt.slice(0, 10)}  ${f.id.padEnd(28)} ${f.theme.padEnd(15)} ${f.template.padEnd(14)} ${f.status}${f.publications.length ? `, published ${f.publications.at(-1)!.date}` : ''}${m?.views !== undefined ? `, ${m.views} views` : ''}${m?.reach !== undefined ? `, reached ${m.reach} people` : ''}${f.review ? `, ${f.review.verdict}` : ''}`;
    }).concat(l.followers.length ? [`followers: ${l.followers.slice(-6).map((x) => `${x.count} (${x.date})`).join(', ')}`] : []).join('\n') || 'no films yet');
    return EXIT.ok;
  },

  async doctor() {
    const r = summarise(await doctor(ROOT, loadBrand(), flag.browser ? here(flag.browser) : null, true));
    print({ ok: r.status !== 'fail', checks: r.checks }, lines(r.checks, true).replace(/^ {3}/gm, ''));
    return r.status === 'fail' ? EXIT.usage : EXIT.ok;
  },

  async setup() {
    const all = [...new Set(Object.values(loadBrand().voices).filter((v) => v.engine === 'piper').map((v) => v.model))];
    const steps = await setup(ROOT, flag['skip-voice'] ? [] : flag.voice ? [flag.voice] : all, log);
    const bad = steps.some((s) => !s.ok && !s.optional);
    print({ ok: !bad, steps }, bad ? 'the computer is not ready' : 'ready. Next: npm run smoke');
    return bad ? EXIT.usage : EXIT.ok;
  },

  smoke: () => smoke(openShop(path.join(ROOT, 'out/smoke')), findBrowser(ROOT)),
};

// a promise lost inside a dependency must still end in a readable error and an exit code
process.on('unhandledRejection', (e) => fail(['render', 'batch', 'retry'].includes(command ?? '') ? EXIT.render : EXIT.usage, String((e as Error)?.message ?? e).split('\n').slice(0, 3).join('\n')));

if (!command || flag.help || !commands[command]) {
  if (command && !commands[command] && !flag.help) fail(EXIT.usage, `there is no command "${command}"`, { hint: `commands: ${Object.keys(commands).join(', ')}` });
  process.stdout.write(`${HELP}\n`);
  process.exit(EXIT.ok);
}
try {
  process.exitCode = await commands[command]!();
} catch (e) {
  if (e instanceof AssetError) fail(EXIT.input, e.message, { hint: e.hint });
  if (e instanceof z.ZodError) fail(EXIT.input, 'the file does not follow the format', { issues: explain(e) });
  fail(EXIT.usage, (e as Error).message);
}
// ONNX Runtime and the browser may keep handles open
process.exit(process.exitCode ?? 0);
