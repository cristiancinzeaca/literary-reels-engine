import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseWords, plainText, spokenText } from '../src/core/markup.ts';
import { resolveReel } from '../src/core/resolve.ts';
import { letterPlan } from '../src/core/plans.ts';
import { BrandSchema, LIMITS, TEMPLATES, THEMES, type Reel, type TemplateId } from '../src/core/schema.ts';
import { readStories, StorySchema, toReel } from '../src/core/story.ts';
import { TEMPLATE_META, THEME_PLAN } from '../src/core/templates.ts';
import { buildTimeline, TimelineError, toSrt } from '../src/core/timeline.ts';
import { planTyping } from '../src/core/typing.ts';
import { storyJsonSchema } from '../src/core/json-schema.ts';
import { sentences } from '../src/voice/normalize-es.ts';
import { checkText, checkTiming } from '../src/qa/text.ts';

const brand = BrandSchema.parse(JSON.parse(readFileSync('config/brand.json', 'utf8')));
const story = (o: Record<string, unknown> = {}) => StorySchema.parse({ id: 'prueba', theme: 'nostalgia', emotion: 'nostalgia', hook: 'Nadie abre esa puerta.', scenes: ['Ni siquiera el viento.'], close: 'Está pintada.', ...o });
const reel = (o: Record<string, unknown> = {}): Reel => toReel(story(o));
const time = (r: Reel) => {
  const x = resolveReel(r, brand);
  return buildTimeline(x, { seed: x.seed });
};

test('markup keeps what is seen apart from what is said', () => {
  const src = 'Estoy ~~solo~~ muy *bien*.';
  assert.equal(plainText(src), 'Estoy solo muy bien.');
  assert.equal(spokenText(src), 'Estoy muy bien.');
  const w = parseWords(src);
  assert.equal(w[1]!.strike, true);
  assert.equal(w[3]!.runs[0]!.italic, true);
  assert.equal(parseWords('uno|dos')[1]!.breakBefore, true);
});

test('themes accept Spanish names, and bad input is refused', () => {
  assert.equal(reel({ theme: 'Psicología' }).theme, 'psychology');
  assert.equal(reel({ theme: 'humor negro' }).theme, 'dark-humor');
  assert.throws(() => reel({ theme: 'motivación' }));
  assert.throws(() => reel({ id: 'Con Espacios' }));
  assert.throws(() => reel({ colour: 'red' }));
  assert.throws(() => reel({ emotion: undefined }));
  assert.equal(reel({ emotion: 'Sorpresa' }).emotion[0], 'surprise');
});

test('the format forgives synonyms, one-string scripts and shared defaults', () => {
  const one = reel({ hook: undefined, scenes: undefined, close: undefined, script: 'Uno.\n> Dos.\n...\nTres.' });
  assert.equal(one.hook.text, 'Uno.');
  assert.equal(one.body[0]!.say, 'Dos.');
  assert.equal(one.body[0]!.text, '');
  assert.ok(one.body[1]!.seconds! > 1, 'three dots are a silent scene');
  assert.equal(one.close.text, 'Tres.');
  const old = toReel(StorySchema.parse({ id: 'viejo', theme: 'satire', emotion: 'laughter', hook: 'A', body: ['B', { say: 'C' }], close: 'D', voice: false, music: 'duet', props: { neon: 'green' }, post: { caption: 'x', hashtags: ['y'] } }));
  assert.equal(old.body[1]!.say, 'C');
  assert.equal(old.props.neon, 'green');
  assert.equal(old.music && old.music.mood, 'duet');
  assert.equal(old.post.caption, 'x');
  const many = readStories({ defaults: { theme: 'satire', emotion: 'laughter', audio: { music: false } }, stories: [{ id: 'a', hook: 'A', scenes: ['B'] }, { id: 'b', theme: 'aging', hook: 'A', scenes: ['B'], audio: { effects: false } }] });
  assert.ok(many.ok);
  if (many.ok) {
    assert.equal(many.stories[1]!.theme, 'aging');
    assert.equal(many.stories[1]!.audio!.music, false, 'defaults reach nested fields');
  }
});

test('mistakes are explained with the path of the field', () => {
  const r = readStories({ stories: [{ id: 'x', theme: 'satire', emotion: 'laughter', hook: 'A', scenes: [{ text: 'B', camera: 'fly' }] }] });
  assert.ok(!r.ok && r.issues.some((i) => i.startsWith('x › scenes.0.camera')), JSON.stringify(r));
  const s = storyJsonSchema() as { $defs: { story: { properties: Record<string, unknown> } } };
  for (const k of ['id', 'title', 'theme', 'emotion', 'style', 'template', 'hook', 'scenes', 'audio', 'subtitles', 'signature', 'facebook', 'output']) assert.ok(k in s.$defs.story.properties, k);
});

test('every template is timed between 12 and 25 seconds with its hook inside the first two', () => {
  for (const template of TEMPLATES) {
    const tl = time(reel({ template }));
    assert.ok(tl.duration >= LIMITS.minSeconds && tl.duration <= LIMITS.maxSeconds, `${template}: ${tl.duration}`);
    assert.equal(tl.frames, Math.round(tl.duration * 30));
    const typed = tl.strokes.filter((s) => s.beat === 0 && s.kind !== 'return').at(-1)?.t;
    // a hand that writes is followed while it writes; everything else is complete in two seconds
    assert.ok((typed ?? tl.beats[0]!.reveal.at(-1)!) <= (template === 'letter' ? 3.4 : 2.1), `${template}: hook at ${typed ?? tl.beats[0]!.reveal.at(-1)}`);
    for (let i = 1; i < tl.beats.length; i++) assert.ok(tl.beats[i]!.start > tl.beats[i - 1]!.end - 0.001, `${template}: lines overlap`);
    assert.ok(tl.signature!.in > tl.beats.at(-1)!.end);
  }
});

test('the requested length is met by stretching silences only', () => {
  const short = time(reel({ duration: 13 }));
  const long = time(reel({ duration: 17 }));
  assert.ok(long.duration > short.duration);
  assert.ok(Math.abs(short.beats[0]!.end - short.beats[0]!.start - (long.beats[0]!.end - long.beats[0]!.start)) < 1e-9);
});

test('a script that cannot fit explains how much to cut', () => {
  const l = 'Una frase demasiado larga que nadie va a leer en un teléfono mientras espera el autobús, de verdad que no.';
  assert.throws(() => time(reel({ scenes: [l, l, l, l, l] })), (e: unknown) => e instanceof TimelineError && /cut about \d+ characters/.test(e.hint));
});

test('the typewriter types a word, regrets it and crosses it out', () => {
  const p = planTyping('Estoy ~~solo~~ bien.', { beat: 0, seed: 1, firstRow: 0 });
  const x = p.strokes.filter((s) => s.kind === 'x');
  assert.equal(x.length, 4);
  const typed = p.strokes.filter((s) => s.kind === 'key' && s.col >= 6 && s.col < 10);
  assert.equal(typed.map((s) => s.ch).join(''), 'solo');
  assert.ok(x[0]!.t > typed.at(-1)!.t + 0.2, 'there is a hesitation before the x');
  assert.deepEqual(planTyping('Hola.', { beat: 0, seed: 1, firstRow: 0 }), planTyping('Hola.', { beat: 0, seed: 1, firstRow: 0 }));
});

test('speech text is split into sentences and clauses', () => {
  const s = sentences('—Depende… ¿Quién lo pregunta?');
  assert.equal(s.length, 2);
  assert.deepEqual(s[1]!.clauses[0]!.words, ['Quién', 'lo', 'pregunta']);
  assert.equal(s[1]!.clauses[0]!.mark, '?');
  assert.equal(sentences('Ahora, porque cojea.')[0]!.clauses.length, 2);
  assert.deepEqual(sentences('El Sr. Ruiz duerme.')[0]!.clauses[0]!.words.slice(0, 2), ['El', 'señor']);
});

test('Spanish punctuation and unprintable characters are caught before rendering', () => {
  const ids = (o: Record<string, unknown>) => checkText(resolveReel(reel(o), brand)).filter((c) => c.level === 'fail').map((c) => c.id);
  assert.deepEqual(ids({}), []);
  assert.ok(ids({ hook: 'Quién vive aquí?' }).includes('spanish-punctuation'));
  assert.ok(ids({ close: 'Nadie 😢' }).includes('glyphs'));
  assert.ok(ids({ hook: 'Esta es una frase de apertura que tiene demasiadas palabras para dos segundos' }).includes('hook-length'));
});

test('a batch without templates does not repeat the same set twice in a row', () => {
  for (const theme of THEMES) {
    const used: TemplateId[] = [];
    for (let i = 0; i < 6; i++) used.push(resolveReel(reel({ theme, id: `r-${i}` }), brand, used).template);
    used.forEach((t, i) => i && assert.notEqual(t, used[i - 1], `${theme}: ${used.join(', ')}`));
    assert.ok(THEME_PLAN[theme].templates.length >= 3);
  }
});

test('subtitles are valid SubRip', () => {
  const srt = toSrt(time(reel()));
  assert.match(srt, /^1\n00:00:00,\d{3} --> 00:00:0\d,\d{3}\nNadie abre esa puerta\.\n/);
});

test('scenes can ask for time, silence and a longer film', () => {
  const plain = time(reel());
  const slow = time(reel({ scenes: [{ text: 'Ni siquiera el viento.', seconds: 6 }] }));
  assert.ok(slow.beats[1]!.until - slow.beats[1]!.start >= 5.99);
  assert.ok(plain.beats[1]!.until - plain.beats[1]!.start < 5.9);
  const long = time(reel({ scenes: Array.from({ length: 9 }, () => ({ text: 'Ni siquiera el viento.', seconds: 4 })), duration: { max: 60 } }));
  assert.ok(long.duration > 36 && long.duration <= 60);
  const wordless = time(reel({ scenes: ['Uno.', { seconds: 2 }] }));
  assert.equal(wordless.beats[2]!.text, '');
  assert.ok(wordless.beats[2]!.until - wordless.beats[2]!.start >= 2);
});

test('a letter is written with one size of hand from the first word to the last', () => {
  const r = resolveReel(reel({ template: 'letter', hook: 'Hola.', scenes: ['Esta línea es bastante más larga.'], close: 'Adiós.' }), brand);
  const beats = [r.hook, ...r.body, r.close];
  const sizes = beats.map((b, i) => letterPlan(r, b, i, 1).size);
  assert.equal(new Set(sizes).size, 1);
});

test('what the page refuses to be: motivational, needy, or full of borrowed quotations', () => {
  const failed = (o: Record<string, unknown>) => checkText(resolveReel(reel(o), brand)).filter((c) => c.level === 'fail').map((c) => c.id);
  assert.ok(failed({ close: 'Nunca te rindas.' }).includes('cliche'));
  assert.ok(failed({ facebook: { description: 'Etiqueta a quien lo necesite' } }).includes('engagement-bait'));
  assert.ok(failed({ facebook: { description: '«Vivir es arder» — Pablo Neruda' } }).includes('attribution'));
  assert.ok(checkText(resolveReel(reel({ signature: { work: 'Un libro' } }), brand)).some((c) => c.id === 'attribution' && c.level === 'warn'));
  assert.deepEqual(failed({ hook: 'Mi abuelo comentaba el tiempo.' }), []);
});

test('missing pictures, unknown sounds and hurried lines are caught without drawing', () => {
  const failed = (o: Record<string, unknown>) => checkText(resolveReel(reel(o), brand)).filter((c) => c.level === 'fail').map((c) => c.id);
  assert.ok(failed({ template: 'photograph' }).includes('image-missing'));
  assert.ok(failed({ scenes: [{ text: 'Ni siquiera el viento.', sound: 'explosión' }] }).includes('sound'));
  assert.ok(failed({ template: 'letter', hook: 'Hola.', options: { hand: 'antigua' } }).includes('options'), 'an option with a value that does not exist');
  assert.ok(checkText(resolveReel(reel({ template: 'letter', hook: 'Hola.', options: { pluma: 'azul' } }), brand)).some((c) => c.id === 'options' && c.level === 'warn'));
  const r = resolveReel(reel(), brand);
  const checks = checkTiming(r, buildTimeline(r, { seed: r.seed }));
  for (const id of ['hook-time', 'duration', 'reading-speed', 'reading-time', 'last-line-time']) assert.ok(checks.some((c) => c.id === id), id);
});

test('every template has a set, documentation and a sample story', () => {
  const read = readStories(JSON.parse(readFileSync('content/gallery.json', 'utf8')));
  assert.ok(read.ok);
  const samples = read.ok ? read.stories : [];
  for (const t of TEMPLATES) {
    assert.ok(existsSync(`src/film/sets/${t}.ts`), t);
    const m = TEMPLATE_META[t];
    assert.ok(m.device.length > 40 && m.styles.length && m.emotions.length && m.bestFor.length, t);
    assert.ok(samples.some((s) => s.template === t), `no sample for ${t}`);
  }
  assert.ok(TEMPLATES.length >= 15);
});

test('demonstrations and examples follow the format', () => {
  for (const f of ['content/demos.json', 'examples/minimal.json', 'examples/script.json', 'examples/narrated.json', 'examples/photographs.json', 'examples/complete.json', 'examples/weekly-calendar.json']) {
    const r = readStories(JSON.parse(readFileSync(f, 'utf8')));
    assert.ok(r.ok, `${f}: ${r.ok ? '' : r.issues.join('; ')}`);
    if (r.ok) for (const s of r.stories) {
      const x = resolveReel(toReel(s), brand);
      const bad = checkText(x).filter((c) => c.level === 'fail');
      assert.deepEqual(bad, [], `${f} › ${s.id}`);
    }
  }
});
