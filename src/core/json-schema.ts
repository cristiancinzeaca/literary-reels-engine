import { z } from 'zod';
import { MOODS, StoryObject } from './schema.ts';

type Node = Record<string, unknown> & { properties?: Record<string, Node>; items?: Node; anyOf?: Node[] };
/** The short ways of writing a field are resolved before zod sees them, so they are added here by hand. */
const or = (short: Node | Node[], full: Node): Node => {
  const { description, ...rest } = full;
  return { ...(description ? { description } : {}), anyOf: [...[short].flat(), ...(rest.anyOf && Object.keys(rest).length === 1 ? (rest.anyOf as Node[]) : [rest])] };
};
const list = (one: Node): Node[] => [one, { type: 'array', items: one }];

/** The format as JSON Schema: one story, a list, or { defaults, stories }. Editors use it to complete and validate. */
export const storyJsonSchema = (): Record<string, unknown> => {
  const story = z.toJSONSchema(StoryObject, { io: 'input', unrepresentable: 'any' }) as Node;
  delete story.$schema;
  const p = story.properties!;
  const { description: _d, ...scene } = p.scenes!.items!;
  const inScene = (scene as Node).properties!;
  const cue = inScene.sound!.anyOf![0]!;
  inScene.sound = { description: 'One sound, or several', anyOf: [{ type: 'string' }, ...list(or({ type: 'string' }, cue))] };
  const line: Node = { anyOf: [{ type: 'string', maxLength: 180, description: 'What is written on screen' }, { $ref: '#/$defs/scene' }] };
  p.hook = { description: p.hook!.description, ...line };
  p.close = { description: p.close!.description, ...line };
  p.scenes = { ...p.scenes!, items: line };
  p.emotion = or(p.emotion!.items!, p.emotion!);
  p.audio!.properties!.music = or([{ type: 'boolean', const: false }, { enum: [...MOODS], description: 'A mood' }, { type: 'string', description: 'A track of yours: "asset:<id>" or a path' }], p.audio!.properties!.music!.anyOf![1]!);
  p.subtitles = or({ enum: ['auto', 'always', 'off'] }, p.subtitles!);
  p.signature = or({ type: 'string' }, p.signature!);
  p.duration = or({ type: 'number', description: 'Target in seconds' }, p.duration!);
  const layer = or({ type: 'string' }, p.overlays!.items!);
  p.overlays = { description: p.overlays!.description, anyOf: [...layer.anyOf!, { type: 'array', maxItems: 3, items: layer }] };
  // not every validator understands \p{L}
  p.output = { ...p.output!, pattern: '^[0-9A-Za-z\u00c0-\u024f][0-9A-Za-z\u00c0-\u024f ._-]*$' };
  p.$schema = { type: 'string' };
  p.script = { type: 'string', description: 'The whole story in one string, instead of hook, scenes and close: one line per scene; ">" starts a line that is heard and not written; "..." alone is a silent scene' };
  delete story.required;
  story.required = ['id', 'theme', 'emotion'];
  story.anyOf = [{ required: ['hook', 'scenes'] }, { required: ['script'] }];
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: 'Literary Reels story',
    description: 'One story, a list of stories, or { defaults, stories }. See docs/STORY_FORMAT.md',
    anyOf: [
      { $ref: '#/$defs/story' },
      { type: 'array', items: { $ref: '#/$defs/story' }, minItems: 1 },
      {
        type: 'object', required: ['stories'], additionalProperties: false,
        properties: {
          $schema: { type: 'string' }, title: { type: 'string' }, note: { type: 'string' }, week: { type: ['string', 'number'] }, from: { type: 'string' }, to: { type: 'string' },
          defaults: { type: 'object', description: 'Fields shared by every story; a story can override them' },
          stories: { type: 'array', minItems: 1, items: { type: 'object', description: 'A story, without the fields already in defaults', properties: p, additionalProperties: false } },
        },
      },
    ],
    $defs: { story, scene },
  };
};
