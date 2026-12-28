# Design

**One rule: the text is part of the scene, not a caption.** If the words could be lifted off the picture and put on another one, the set is not finished.

- *Something physical reveals the words*: sunlight, a flame, a key, a finger, a pen, a printer, a slide that falls into place. There are no titles that fade and slide.
- *One idea per film.* Each set has one moving thing to look at and one accent colour with a reason.
- *Silence before the turn.* Picture, music and voice leave room for the last line.
- *Spanish typography.* The house face is Ibarra Real Nova, a revival of the types cut for the Royal Academy's *Quijote*, printed in Madrid in 1780. Quotes and dialogue dashes hang in the margin; articles and prepositions are not left at the end of a line.
- *Recognised by the way of telling*, not by a logo: the signature is written by hand at the end, small, and that is all.

## From JSON to MP4

```
story.json
  src/core/story.ts        reads the public format, forgives synonyms, explains mistakes
  src/core/resolve.ts      decides what was left open: template, music, voice, seed
  src/voice/               speaks the lines and times every word
  src/core/timeline.ts     one clock for picture, sound and subtitles
  src/qa/text.ts           checks before spending a second of rendering
  src/film/                draws; src/qa/visual.ts looks at still frames of the result
  src/audio/               composes, synthesises, mixes
  src/render/              films with Remotion, joins picture and sound
  src/qa/file.ts           measures the finished file
  src/cli/produce.ts       leads all of this and corrects what can be corrected
  src/editorial/           remembers, imports numbers, proposes
```

The picture and the sound are made apart. A new voice level, another track or a new post text never draws a film again.

## A frame

`src/film/engine.ts` asks the set for `frame(t)`: numbers for the shader, particles, and a function that paints the words. `gl/pipeline.ts` then draws:

1. the words into a texture (coverage, how far each one has been revealed, a flag) and two blurred copies, so that the set can light them, burn them, or put them out of focus;
2. the shader of the set, in linear light with high dynamic range;
3. particles;
4. bloom, halation, lens, tone curve;
5. overlays of the library, if the story has any;
6. signature and subtitles, burnt into the print;
7. grain and wear.

A frame depends only on its number, so frames can be drawn in any order and a film can be repeated exactly. When a film loops, the last 0.4 seconds dissolve into the moments before the first frame.

Pictures (`sets/photo.ts`) come with a map of distances. With it the camera moves inside the photograph, what is near passes in front of what is far, and the focus travels. The words have their own mask, which is what the legibility check measures: the difference in luminance between the letters and what surrounds them, line by line, at the moment when each one must be read.

## Adding a template

1. Add its id to `TEMPLATES` in `src/core/schema.ts`.
2. Describe it in `src/core/templates-stories.ts`: device, limits, rhythm, options, sounds. The documents and the command line read it from there.
3. Write `src/film/sets/<id>.ts`, exporting `{ fonts, build }`. The shader implements `vec3 scene(vec2 px, inout float mask)` in design pixels (1080×1920, y downwards) and writes the visible words to `mask`.
4. Register it in `src/film/sets/index.ts`, add a sample to `content/gallery.json`, and add it to the themes it suits in `THEME_PLAN`.
5. `npm run typecheck && npm test`, `npm run preview -- --input content/gallery.json --only g-<id>`, `npm run limits -- <id>` (the shortest and the longest story it admits), `npm run docs`.

The tests fail until all of this exists.

## Making more library

| Tool | Makes | Needs |
|---|---|---|
| `python3 tools/imagery/surfaces.py --out assets` | textures, overlays, particles, elements | numpy, opencv-python-headless |
| `python3 tools/imagery/scenes.py <names> --out assets/backgrounds` | photographic scenes with their distance maps | Blender as a module (`pip install bpy`) |
| `npm run library` | sounds, music, drawings, `library.json` | nothing else |
| `npm run docs` | the documents that come from the code | nothing else |
