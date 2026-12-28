import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exportPosts } from '../src/cli/catalog.ts';
import { deliveredWith, editorialChecks } from '../src/cli/editorial-checks.ts';
import { TEMPLATES, THEMES, type TemplateId } from '../src/core/schema.ts';
import { StorySchema } from '../src/core/story.ts';
import { planCalendar } from '../src/editorial/calendar.ts';
import { day, importMetrics, mapColumns, parseNumber, parseTable } from '../src/editorial/import.ts';
import { remember, type FilmRecord, type Ledger } from '../src/editorial/ledger.ts';
import { EVIDENCE, recommend } from '../src/editorial/recommend.ts';
import { similarity } from '../src/editorial/similar.ts';

// Every number in this file is made up to test the arithmetic. None of them describes a real film.
const film = (i: number, o: Partial<FilmRecord> = {}): FilmRecord => ({
  id: `f-${i}`, title: `Película ${i}`, theme: THEMES[i % THEMES.length]!, emotion: ['laughter'], template: TEMPLATES[i % TEMPLATES.length]!, lines: [`Línea ${i}`], seconds: 18, narrated: i % 2 === 0, music: 'duet', status: 'ready',
  renderedAt: `2027-01-${String((i % 27) + 1).padStart(2, '0')}T10:00:00Z`, description: `Descripción única número ${i} de la prueba`, hashtags: [], publications: [], metrics: [], ...o,
});
const ledger = (films: FilmRecord[]): Ledger => ({ version: 1, films, followers: [] });

test('numbers are read as people and Meta write them', () => {
  const cases: [string, number | undefined][] = [['1234', 1234], ['1.234', 1234], ['1,234', 1234], ['12.345.678', 12345678], ['1.234,5', 1234.5], ['1,234.5', 1234.5], ['3,4', 3.4], ['0.456', 0.456], ['12,3 %', 0.123], ['45%', 0.45], ['1:05', 65], ['2,5 mil', 2500], ['3.4K', 3400], ['1,2 M', 1200000], ['', undefined], ['--', undefined], ['N/A', undefined]];
  for (const [s, v] of cases) assert.ok(v === undefined ? parseNumber(s) === undefined : Math.abs(parseNumber(s)! - v) < 1e-9, `${s} → ${parseNumber(s)}`);
  assert.equal(day('2027-01-31'), '2027-01-31');
  assert.equal(day('31/01/2027'), '2027-01-31');
  assert.equal(day('01/31/2027 14:05'), '2027-01-31');
});

test('tables survive quotes, line breaks, semicolons and a BOM', () => {
  assert.deepEqual(parseTable('\uFEFFa;b\n"uno;dos";"dice ""hola""\ny se va"\n'), [{ a: 'uno;dos', b: 'dice "hola"\ny se va' }]);
  const { map, ignored } = mapColumns(['Identificador de la publicación', 'Enlace permanente', 'Descripción', 'Visualizaciones', 'Alcance', 'Veces que se compartió', 'Reacciones, comentarios y veces compartido', 'Average Seconds viewed', 'Color']);
  assert.deepEqual([...map.values()], ['postId', 'url', 'description', 'views', 'reach', 'shares', 'averageWatchSeconds']);
  assert.ok(ignored.includes('Color') && ignored.includes('Reacciones, comentarios y veces compartido'));
});

test('statistics find their film by id, post, link or text, and unknown stays unknown', () => {
  const l = ledger([film(1), film(2, { publications: [{ platform: 'facebook', date: '2027-01-02', postId: '777' }] }), film(3)]);
  const csv = 'Post ID,Permalink,Description,Views,Reach,Shares,Date\n999,https://facebook.com/reel/999,"Descripción única número 1 de la prueba\nsegunda línea",500,400,3,2027-01-05\n777,,,1.200,,,\n555,,Otra cosa completamente distinta,10,10,0,\n';
  const r = importMetrics(l, csv, { source: 'prueba.csv', capturedAt: '2027-01-12', json: false });
  assert.deepEqual(r.matched.map((m) => m.id), ['f-1', 'f-2']);
  assert.deepEqual(r.unmatched, ['555']);
  assert.equal(l.films[0]!.metrics[0]!.views, 500);
  assert.equal(l.films[0]!.publications[0]!.postId, '999', 'the link is remembered for next time');
  assert.equal(l.films[1]!.metrics[0]!.reach, undefined);
  importMetrics(l, csv, { source: 'prueba.csv', capturedAt: '2027-01-12', json: false });
  assert.equal(l.films[0]!.metrics.length, 1, 'the same export twice is one snapshot');
  importMetrics(l, '[{"id":"f-3","views":80,"averageWatchSeconds":9}]', { source: 'x.json', capturedAt: '2027-01-12', json: true });
  assert.equal(l.films[2]!.metrics[0]!.retention, 0.5, 'retention follows from the average time');
});

test('without enough films there is no advice about results', () => {
  const l = ledger(Array.from({ length: EVIDENCE.films - 1 }, (_, i) => film(i, { metrics: [{ capturedAt: '2027-02-20', source: 't', reach: 1000, shares: i }] })));
  const a = recommend(l);
  assert.equal(a.enough, false);
  assert.equal(a.findings.length, 0);
  assert.match(a.summary, /Not enough data/);
  assert.ok(a.explore.length > 0);
});

test('small audiences and fresh films are left out, and chance is not mistaken for talent', () => {
  const noisy = ledger(Array.from({ length: 24 }, (_, i) => film(i, { template: i % 2 ? 'chat' : 'letter', theme: 'satire', narrated: true, metrics: [{ capturedAt: '2027-02-20', source: 't', reach: 1000, shares: [5, 5, 6, 6, 4, 4, 7, 7, 5, 5, 6, 6][i % 12]! }] })));
  assert.equal(recommend(noisy).findings.length, 0);
  const l = ledger([film(0, { metrics: [{ capturedAt: '2027-02-20', source: 't', reach: 20, shares: 9 }] }), film(1, { publications: [{ platform: 'facebook', date: '2027-02-19' }], metrics: [{ capturedAt: '2027-02-20', source: 't', reach: 5000, shares: 9 }] })]);
  assert.equal(recommend(l).basis.usable, 0);
  assert.equal(recommend(l).basis.excluded.length, 2);
});

test('a real difference is found, with its size and its evidence', () => {
  const l = ledger(Array.from({ length: 24 }, (_, i) => film(i, { template: i % 3 === 0 ? 'chat' : 'letter', theme: 'satire', narrated: true, metrics: [{ capturedAt: '2027-02-20', source: 't', reach: 1000, shares: i % 3 === 0 ? 30 + i : 5 + (i % 4) }] })));
  const a = recommend(l);
  const f = a.findings.find((x) => x.dimension === 'template' && x.value === 'chat')!;
  assert.ok(f && f.median > f.others && f.films === 8 && f.chance < 0.01);
  assert.equal(f.evidence, 'moderate');
});

test('the calendar rotates themes and never repeats a template two days running', () => {
  const slots = planCalendar(ledger([]), { from: '2027-01-30', days: 14, perDay: 1, images: true });
  assert.equal(slots.length, 14);
  assert.equal(slots[2]!.date, '2027-02-01');
  slots.forEach((s, i) => i && assert.notEqual(s.template, slots[i - 1]!.template));
  assert.ok(new Set(slots.slice(0, 7).map((s) => s.theme)).size >= 6);
});

test('two months of films use every set and one voice in three', () => {
  const slots = planCalendar(ledger([]), { from: '2027-01-01', days: 30, perDay: 2, images: true });
  assert.ok(new Set(slots.map((s) => s.template)).size >= 20);
  const voices = slots.flatMap((s, i) => (s.narrated ? [i] : []));
  assert.ok(voices.length >= 15 && voices.length <= 20, `${voices.length}`);
  voices.forEach((v, i) => i && assert.ok(v - voices[i - 1]! >= 3));
});

test('echoes of earlier stories are noticed', () => {
  assert.equal(similarity('Nadie se sienta en la silla del abuelo.', 'nadie se sienta en la silla del abuelo'), 1);
  assert.ok(similarity('Nadie se sienta en la silla del abuelo.', 'Nadie se sentaba en la silla de mi abuelo.') > 0.6);
  assert.ok(similarity('Nadie se sienta en la silla del abuelo.', 'Se vende alma. Poco uso.') < 0.2);
  const story = (o: Record<string, unknown> = {}) => StorySchema.parse({ id: 'nueva', theme: 'satire', emotion: 'laughter', template: 'chat', hook: 'Se vende un alma con poco uso.', scenes: ['Un solo dueño.'], ...o });
  const l = ledger([film(1, { lines: ['Se vende un alma con poco uso.'] })]);
  const level = (id: string, used: TemplateId[] = [], s = story(), led = l) => editorialChecks(s, [s], led, used).find((c) => c.id === id)!.level;
  assert.equal(level('originality'), 'fail');
  assert.equal(level('originality', [], story({ hook: 'El reloj de la cocina atrasa.' })), 'pass');
  assert.equal(level('template-repetition', ['letter', 'chat']), 'warn');
  assert.equal(level('template-repetition', ['chat', 'letter']), 'pass');
  const published = ledger([film(1, { id: 'nueva', lines: ['Otra cosa.'], publications: [{ platform: 'facebook', date: '2027-01-02' }] })]);
  assert.equal(level('duplicate-id', [], story(), published), 'fail');
  const told = deliveredWith(process.cwd());
  assert.ok(told.length >= 10);
  const echo = editorialChecks(story({ hook: 'Papá, me voy mañana.' }), [], ledger([]), [], told).find((c) => c.id === 'originality')!;
  assert.equal(echo.level, 'fail', 'the demonstration films count as already told');
});

test('rendering again keeps publications and numbers', () => {
  const l = ledger([film(1, { publications: [{ platform: 'facebook', date: '2027-01-02', postId: '1' }], metrics: [{ capturedAt: '2027-01-09', source: 't', views: 10 }] })]);
  const { publications: _p, metrics: _m, ...fresh } = film(1, { title: 'Nuevo título' });
  remember(l, fresh);
  assert.equal(l.films.length, 1);
  assert.equal(l.films[0]!.title, 'Nuevo título');
  assert.equal(l.films[0]!.publications.length, 1);
  assert.equal(l.films[0]!.metrics.length, 1);
  assert.equal(exportPosts('/nonexistent', l, 'csv').count, 0);
});
