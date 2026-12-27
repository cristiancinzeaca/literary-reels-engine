import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Story, TemplateId } from '../core/schema.ts';
import { readStories } from '../core/story.ts';
import type { Ledger } from '../editorial/ledger.ts';
import { closest } from '../editorial/similar.ts';
import type { Check } from '../qa/types.ts';

const linesOf = (s: Story): string[] => [s.hook, ...s.scenes, ...(s.close ? [s.close] : [])].flatMap((x) => [x.text, typeof x.narration === 'string' ? x.narration : '']).map((x) => x.replace(/[*~|]/g, '').trim()).filter(Boolean);

type Told = { id: string; lines: string[] };
/** The films delivered with the project were already told, even on a computer that did not make them. */
export const deliveredWith = (root: string): Told[] => {
  const f = path.join(root, 'content/demos.json');
  if (!existsSync(f)) return [];
  const r = readStories(JSON.parse(readFileSync(f, 'utf8')));
  return r.ok ? r.stories.map((s) => ({ id: s.id, lines: linesOf(s) })) : [];
};

/** Compares a story with everything made before it: same id, same words, same template again. */
export const editorialChecks = (story: Story, batch: readonly Story[], ledger: Ledger, used: readonly TemplateId[], delivered: readonly Told[] = []): Check[] => {
  const out: Check[] = [];
  const mine = linesOf(story);
  const old = ledger.films.find((f) => f.id === story.id);
  const changed = old && old.lines.join('\n') !== mine.join('\n');
  const taken = !old && delivered.some((d) => d.id === story.id && !d.lines.some((l) => mine.includes(l)));
  out.push(taken
    ? { id: 'duplicate-id', level: 'fail', value: story.id, message: `"${story.id}" is one of the films delivered with the project`, hint: 'give this story another id' }
    : changed && old.publications.length
    ? { id: 'duplicate-id', level: 'fail', value: story.id, message: `"${story.id}" was published on ${old.publications[0]!.date} with other words`, hint: 'give this story a new id: the old one keeps the statistics of the published film' }
    : { id: 'duplicate-id', level: 'pass', message: old ? 'known story' : 'the id is new' });

  const others = [
    ...ledger.films.filter((f) => f.id !== story.id && f.status === 'ready').map((f) => ({ id: f.id, lines: f.lines })),
    ...batch.filter((s) => s.id !== story.id && !ledger.films.some((f) => f.id === s.id)).map((s) => ({ id: s.id, lines: linesOf(s) })),
    ...delivered.filter((d) => d.id !== story.id && !ledger.films.some((f) => f.id === d.id) && !batch.some((s) => s.id === d.id)),
  ];
  const echo = closest(mine.filter((l) => l.split(/\s+/).length > 2), others);
  out.push(!echo || echo.score < 0.62
    ? { id: 'originality', level: 'pass', message: others.length ? `nothing too close to the other ${others.length} stories` : 'first story' }
    : { id: 'originality', level: echo.score >= 0.86 ? 'fail' : 'warn', value: Math.round(echo.score * 100) / 100, message: `"${echo.line}" sounds like "${echo.other}" in ${echo.film}`, hint: 'say something else, or keep it only if the echo is on purpose' });

  if (story.template) {
    const recent = used.slice(-8);
    const times = recent.filter((t) => t === story.template).length;
    const again = used.at(-1) === story.template;
    out.push(again || times >= 3
      ? { id: 'template-repetition', level: 'warn', value: story.template, message: again ? `the previous film also used "${story.template}"` : `"${story.template}" appears ${times} times in the last ${recent.length} films`, hint: 'leave "template" out and the engine will choose one that has rested' }
      : { id: 'template-repetition', level: 'pass', message: 'the template has rested' });
  }
  return out;
};
