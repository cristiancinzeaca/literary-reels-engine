/* Writes the documents that come straight from the code, so that they cannot disagree with it: npm run docs */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { KINDS, listAssets } from '../src/assets/library.ts';
import { MOOD_NOTES } from '../src/audio/score.ts';
import { ROOT } from '../src/cli/shell.ts';
import { storyJsonSchema } from '../src/core/json-schema.ts';
import { AMBIENCES, CAMERAS, EMOTIONS, MOODS, STYLES, TEMPLATES, THEMES, TRANSITIONS } from '../src/core/schema.ts';
import { FOLEY_IDS, TEMPLATE_META, THEME_PLAN } from '../src/core/templates.ts';

const write = (f: string, text: string) => {
  writeFileSync(path.join(ROOT, f), text.endsWith('\n') ? text : `${text}\n`);
  console.log(f);
};
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
const code = (list: readonly string[]) => list.map((x) => `\`${x}\``).join(', ');

write('docs/story.schema.json', JSON.stringify(storyJsonSchema(), null, 2));

const gallery = JSON.parse(readFileSync(path.join(ROOT, 'content/gallery.json'), 'utf8')) as { stories: (Record<string, unknown> & { template: string })[] };
write('docs/TEMPLATES.md', `# Templates

<!-- Written by \`npm run docs\` from src/core/templates*.ts. Do not edit by hand. -->

${TEMPLATES.length} sets. Each one is a place or an object with its own light, movement and sounds, not a background. The same information as JSON: \`npm run -s templates -- --json\`.

![One frame of each template](templates.jpg)

| Template | What it is | Best themes | Characters: hook / scene / close | Picture |
|---|---|---|---|---|
${TEMPLATES.map((t) => { const m = TEMPLATE_META[t]; return `| [\`${t}\`](#${t}) | ${m.title} | ${m.bestFor.slice(0, 4).join(', ')} | ${m.limits.hook} / ${m.limits.body} / ${m.limits.close} | ${m.images === 'required' ? 'needed' : m.images ? 'optional' : '–'} |`; }).join('\n')}

## Choosing

Leave \`template\` out and the engine picks one that suits the theme and the style and has not been used lately. These are the sets and moods it considers:

| Theme | Templates | Music |
|---|---|---|
${THEMES.map((t) => `| ${t} | ${code(THEME_PLAN[t].templates)} | ${code(THEME_PLAN[t].moods)} |`).join('\n')}

${TEMPLATES.map((t) => {
  const m = TEMPLATE_META[t];
  const s = gallery.stories.find((x) => x.template === t);
  return `## ${t}

**${m.title}.** ${m.device}

- Themes: ${m.bestFor.join(', ')}
- Emotions: ${m.emotions.join(', ')}
- Styles: ${m.styles.join(', ')}
- Up to ${m.limits.beats} scenes${m.loop ? '; loops without a visible cut' : ''}; ${m.narrated ? 'read by a voice unless `"narration": false`' : 'silent unless `"narration": true`'}${m.images === 'required' ? '; needs at least one picture' : ''}
${m.uses.length ? `- Scene fields it understands: ${code(m.uses)}\n` : ''}${m.animations ? `- \`animation\`: ${code(m.animations)}\n` : ''}${m.props.length ? `
| Option | Values | Default | |
|---|---|---|---|
${m.props.map((p) => `| \`${p.key}\` | ${cell(p.type)} | \`${cell(p.default) || ' '}\` | ${cell(p.help)} |`).join('\n')}
` : ''}${s ? `
\`\`\`json
${JSON.stringify(Object.fromEntries(Object.entries(s).filter(([k]) => !['facebook', 'note'].includes(k))), null, 2)}
\`\`\`
` : ''}`;
}).join('\n')}`);

const assets = listAssets(ROOT);
const NAMES: Record<string, string> = { background: 'Backgrounds', texture: 'Textures', illustration: 'Illustrations', font: 'Fonts', music: 'Music', sound: 'Sounds', overlay: 'Overlays', particle: 'Particles', element: 'Elements' };
write('docs/ASSETS.md', `# Library

<!-- Written by \`npm run docs\` from assets/library.json. Do not edit by hand. -->

Everything in \`assets/\` may be published and redistributed with the project. The origin and terms of each file are in [\`assets/library.json\`](../assets/library.json).

- **Use it** as \`"asset:<id>"\`: in \`image\` (backgrounds, illustrations, textures), in \`overlays\` (overlays, particles, textures, elements), in \`sound\` and in \`audio.music\`.
- **Add to it** by dropping a file in its folder; it can be used at once. Then record where it comes from, or the checks will keep asking:

\`\`\`bash
npm run assets:add -- --file ~/fotos/patio.jpg --kind background --source "own photograph" --license "own work" --tags patio,verano
npm run assets -- --check     # every file readable, licensed and with its own id
\`\`\`

- **Pictures** work best at 1296×2304 or larger, vertical, with nothing important under the words. A grey \`<name>.depth.png\` beside a picture (white = near, black = far) lets the camera move inside it; without one the engine supposes that the foot of the picture is near and the top is far.
- **Never add** stock footage, music, pictures or fonts whose licence does not allow commercial use and redistribution, nor anything of which the origin is unknown.
- **Make more** of the same kind: \`tools/imagery/surfaces.py\` (textures, overlays, particles, elements; needs numpy and OpenCV), \`tools/imagery/scenes.py\` (photographic sets; needs Blender's \`bpy\`) and \`tools/library.ts\` (sounds, music, drawings).

${KINDS.filter((k) => assets.some((a) => a.kind === k)).map((k) => `## ${NAMES[k]}

${k === 'font' ? `${[...new Map(assets.filter((a) => a.kind === 'font').map((a) => [a.info?.title, a.info])).values()].map((i) => `- **${i?.title}** — ${i?.author}, ${i?.license}`).join('\n')}` : `| | |
|---|---|
${assets.filter((a) => a.kind === k).map((a) => `| \`asset:${a.id}\` | ${cell(a.info?.title ?? '')}${a.depth ? ' (with depth)' : ''} |`).join('\n')}`}`).join('\n\n')}

## Made by the engine

These need no file and are used by their plain name.

- **Music**, composed for each film so that it breathes and stops with the story: ${MOODS.map((m) => `\`${m}\` (${MOOD_NOTES[m]})`).join('; ')}
- **Ambience** (\`audio.ambience\`): ${code(AMBIENCES)}
- **Sounds** (\`sound\` in a scene): ${code(FOLEY_IDS)}

## Vocabulary

- **Themes**: ${code(THEMES)}
- **Emotions**: ${code(EMOTIONS)}
- **Styles**: ${code(STYLES)}
- **Camera**: ${code(CAMERAS)}
- **Transitions**: ${code(TRANSITIONS)}
`);
if (!existsSync(path.join(ROOT, 'docs/templates.jpg'))) console.log('docs/templates.jpg is missing: npx tsx tools/sheet.ts');
