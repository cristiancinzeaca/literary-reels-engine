import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { addAsset, AssetError, findPicture, listAssets, locate, validateAssets } from '../src/assets/library.ts';
import { ffmpeg } from '../src/render/ffmpeg.ts';

const root = mkdtempSync(path.join(os.tmpdir(), 'library-'));
after(() => rmSync(root, { recursive: true, force: true }));
mkdirSync(path.join(root, 'assets/backgrounds'), { recursive: true });
const picture = async (f: string, size = '1080x1920') => ffmpeg(['-v', 'error', '-f', 'lavfi', '-i', `color=c=gray:s=${size}`, '-frames:v', '1', f]);

test('a file is discovered by its folder and asks for its licence', async () => {
  await picture(path.join(root, 'assets/backgrounds/patio.jpg'));
  assert.deepEqual(listAssets(root).map((a) => a.id), ['patio']);
  const { issues } = await validateAssets(root);
  assert.ok(issues.some((i) => i.level === 'warn' && /licence/.test(i.message)));
  const a = addAsset(root, { file: path.join(root, 'assets/backgrounds/patio.jpg'), kind: 'background', info: { source: 'own photograph', license: 'own work', tags: ['patio'] } });
  assert.equal(a.info!.license, 'own work');
  assert.deepEqual((await validateAssets(root)).issues, []);
});

test('pictures from outside are copied, damaged ones are refused', async () => {
  const f = path.join(root, 'fuera.png');
  await picture(f);
  const p = await findPicture('fuera.png', root, root);
  assert.equal(p.w, 1080);
  assert.ok(existsSync(path.join(root, 'assets', p.src)));
  writeFileSync(path.join(root, 'rota.jpg'), 'esto no es una foto');
  await assert.rejects(() => findPicture('rota.jpg', root, root), AssetError);
});

test('a missing asset suggests the one that was meant', () => {
  assert.throws(() => locate('asset:pato', root, undefined, ['background']), (e: unknown) => e instanceof AssetError && /patio/.test(e.hint));
  assert.throws(() => addAsset(root, { file: path.join(root, 'nada.jpg'), kind: 'background', info: { source: 'x', license: 'y' } }), AssetError);
});

test('the library of the project is complete and licensed', async () => {
  const { assets, issues } = await validateAssets(process.cwd());
  assert.deepEqual(issues, []);
  for (const kind of ['background', 'texture', 'illustration', 'font', 'music', 'sound', 'overlay', 'particle', 'element']) assert.ok(assets.some((a) => a.kind === kind), `no ${kind}`);
});
