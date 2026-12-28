import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { tidy } from '../src/cli/produce.ts';

const dir = mkdtempSync(path.join(os.tmpdir(), 'cli-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const env = { ...process.env, REELS_LEDGER: path.join(dir, 'ledger.json') };
/** What an agent sees: one JSON object, an exit code, and progress somewhere else. */
const reels = (...args: string[]) => {
  const r = spawnSync(process.execPath, ['bin/reels.mjs', ...args], { encoding: 'utf8', env });
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(r.stdout) as Record<string, unknown>;
  } catch {
    /* plain text */
  }
  return { code: r.status, out: r.stdout, err: r.stderr, json };
};
const file = (name: string, data: unknown) => {
  const f = path.join(dir, name);
  writeFileSync(f, typeof data === 'string' ? data : JSON.stringify(data));
  return f;
};

test('validate answers with JSON and exit code 0', () => {
  const r = reels('validate', '--input', 'examples/minimal.json', '--json');
  assert.equal(r.code, 0, r.out + r.err);
  assert.equal(r.json.ok, true);
});

test('each kind of mistake has its exit code', () => {
  assert.equal(reels('bailar').code, 1);
  assert.equal(reels('validate', '--input', 'no-existe.json').code, 2);
  const typo = reels('validate', '--input', file('typo.json', { id: 'x', theme: 'satire', emotion: 'laughter', hook: 'A', scenes: ['B'], templete: 'chat' }), '--json');
  assert.equal(typo.code, 2);
  assert.match(typo.out + typo.err, /templete/);
  const story = { id: 'sin-foto', theme: 'nostalgia', emotion: 'nostalgia', template: 'photograph', hook: { text: 'Uno.', image: 'asset:no-existe' }, scenes: ['Dos.'], close: 'Tres.' };
  assert.equal(reels('validate', '--input', file('foto.json', story), '--no-voice').code, 2);
  const bad = reels('validate', '--input', file('mala.json', { id: 'mala', theme: 'satire', emotion: 'laughter', hook: 'Sigue tus sueños.', scenes: ['Cree en ti.'], close: 'Nunca te rindas.' }), '--no-voice');
  assert.equal(bad.code, 4, bad.out);
});

test('the skeleton of a story follows the format', () => {
  for (const t of ['head-house', 'chat', 'photograph']) {
    const r = reels('new', '--template', t, '--id', 'nueva');
    assert.equal(r.code, 0);
    assert.equal(r.json.template, t);
    assert.ok(![1, 2].includes(reels('validate', '--input', file(`${t}.json`, r.out), '--no-voice').code!), t);
  }
});

test('calendar, history, statistics and recommendations work from an empty memory', () => {
  const c = reels('calendar', '--from', '2027-01-04', '--days', '7', '--json');
  assert.equal(c.code, 0);
  assert.equal((c.json.slots as unknown[]).length, 7);
  assert.equal(reels('recommend', '--json').json.enough, false);
  assert.equal(reels('publish', '--id', 'nadie', '--post-id', '1').code, 2);
  const s = reels('stats', '--input', file('m.csv', 'id,views\nnadie,10\n'), '--followers', '1.520', '--date', '2027-01-31', '--json');
  assert.equal(s.code, 0, s.err);
  assert.deepEqual((s.json.followers as { count: number }).count, 1520);
  assert.deepEqual(JSON.parse(readFileSync(env.REELS_LEDGER, 'utf8')).films, []);
});

test('the cache forgets what can be made again, and nothing else', () => {
  const cache = path.join(dir, 'cache');
  const old = (f: string, days: number): string => {
    mkdirSync(path.join(cache, path.dirname(f)), { recursive: true });
    writeFileSync(path.join(cache, f), '');
    const then = new Date(Date.now() - days * 86400e3);
    utimesSync(path.join(cache, f), then, then);
    return f;
  };
  const go = [old('work/a', 3), old('film/a.mp4', 31), old('voice/a.wav', 181)];
  const stay = [old('work/b', 1), old('film/b.mp4', 29), old('voice/b.wav', 179), old('node/bin', 400), old('tools/x', 400)];
  tidy(cache);
  assert.deepEqual(go.filter((f) => existsSync(path.join(cache, f))), []);
  assert.deepEqual(stay.filter((f) => !existsSync(path.join(cache, f))), []);
  tidy(path.join(dir, 'no-cache-yet'));
});

test('a long answer arrives whole at a slow reader', { skip: process.platform === 'win32' }, () => {
  const r = spawnSync('sh', ['-c', `"$0" bin/reels.mjs validate --input content/gallery.json --no-voice --json | { sleep 2; cat; }`, process.execPath], { encoding: 'utf8', env, maxBuffer: 1e8 });
  assert.ok(r.stdout.length > 65536, `${r.stdout.length}`);
  assert.equal((JSON.parse(r.stdout) as { stories: unknown[] }).stories.length, 22);
});

test('templates, assets, schema and help are readable by a machine', () => {
  assert.ok((reels('templates', '--json').json.templates as unknown[]).length >= 15);
  assert.ok((reels('assets', '--json').json.assets as unknown[]).length > 100);
  assert.deepEqual(reels('schema').json, JSON.parse(readFileSync('docs/story.schema.json', 'utf8')), 'run npm run docs');
  assert.match(reels('--help').out, /Exit codes/);
});
