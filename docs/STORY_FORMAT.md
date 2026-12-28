# The story format

One JSON object is one film. A file can hold one story, a list, or `{ "defaults": {...}, "stories": [...] }`. The machine-readable version is [story.schema.json](story.schema.json); put `"$schema": "../docs/story.schema.json"` in a file and most editors will complete and check it.

The smallest valid story:

```json
{
  "id": "ejemplo-minimo",
  "theme": "satire",
  "emotion": "laughter",
  "hook": "Sea usted feliz",
  "scenes": ["en cómodos plazos.", "Sin entrada."],
  "close": "Sin salida."
}
```

Examples of everything else are in [`examples/`](../examples).

## Fields

| Field | Values | If you leave it out |
|---|---|---|
| `id` | lowercase letters, digits, hyphens. Unique for ever: it links the film with its statistics | required |
| `title` | up to 90 characters. Not shown in the film | the hook |
| `theme` | `human-nature`, `psychology`, `philosophy`, `nostalgia`, `relationships`, `existentialism`, `satire`, `dark-humor`, `absurdity`, `aging`, `childhood`, `mortality` (Spanish names also work) | required |
| `emotion` | one to three: `identification`, `nostalgia`, `surprise`, `laughter`, `curiosity`, `empathy`, `reflection`, `discomfort`, `realization`. The first is the priority | required |
| `style` | a visual style, used to choose the template ([list](ASSETS.md#vocabulary)) | – |
| `template` | one of the [22 templates](TEMPLATES.md) | chosen for the theme and style, avoiding recent ones |
| `hook` | first scene, complete within two seconds | required |
| `scenes` | 1 to 12 scenes, in order | required |
| `close` | last line. Gets a silence before it and time after it | the last scene |
| `narration` | `false`, `true` (the default voice) or a voice from `config/brand.json` | depends on the template |
| `audio` | see [Audio](#audio) | music for the theme, ambience and effects of the template |
| `subtitles` | `"auto"` (only what is heard and not written), `"always"`, `"off"`, or `{ "mode", "size": "large" }` | `auto` |
| `overlays` | see [Overlays](#overlays) | none |
| `signature` | a name, `{ "name", "work", "image", "hand" }` or `false` | "Cristian C.", handwritten |
| `duration` | target in seconds, or `{ "target", "max" }`. Only silences stretch, never words | the natural rhythm, between 12 and 25 s |
| `loop` | `true`: the end flows into the beginning | depends on the template |
| `options` | options of the template | their defaults |
| `facebook` | `{ "description", "hashtags": [] }` | empty |
| `date` | planned day, `2027-01-31` | – |
| `output` | file name without extension | the `id` |
| `seed` | a number. Same seed, same film; another seed, another light, stain or take | from the `id` |
| `note` | for whoever reads the file | – |

Instead of `hook`, `scenes` and `close` you can write the whole story in one string, `script`: one line per scene; a line that starts with `>` is heard and not written; `...` alone is a silent scene. See [script.json](../examples/script.json).

## Scenes

A scene is a text, or an object with any of these fields:

| Field | |
|---|---|
| `text` | what is written on screen, up to 180 characters. `*cursiva*`, `~~tachado~~`, `\|` for a line break. Leave it out for a voice off screen or a scene without words |
| `narration` | what is said, when it differs from the text. `false`: this scene is silent |
| `voice` | another voice for this line |
| `from` | who speaks: a name in `chat`; `"a"`, `"b"` or `"off"` in `cartoon`. In `cartoon`, lines that start with a dash take turns when it is left out, and lines without a dash are captions |
| `seconds` | minimum time on screen |
| `pause` | extra silence afterwards, up to 6 s |
| `image` | `"asset:<id>"` or a path relative to the JSON file (JPEG, PNG, WebP) |
| `camera` | `still`, `push-in`, `pull-out`, `pan-left`, `pan-right`, `tilt-up`, `tilt-down`, `drift`; or `{ "from": [x, y, zoom], "to": [x, y, zoom] }`, where x and y (0 to 1) are the point of the picture in the centre of the frame |
| `focus` | what is sharp: 0 far, 1 near |
| `transition` | how the scene enters: `cut`, `dissolve`, `dip`, `light`, `focus` |
| `animation` | how the words or the characters behave; each template has its own |
| `sound` | a [sound](ASSETS.md#made-by-the-engine), `"asset:<id>"`, a path, or `{ "sound", "at", "volume", "pan", "seconds" }`; or a list of them |
| `note` | for whoever reads the file |

`image`, `camera`, `focus` and `transition` belong to the templates with pictures: `photograph`, `slides`, `engraving`. A scene without `image` continues in the picture of the previous one.

A line with `narration` and no `text` is heard off screen and appears as a cinema subtitle, word by word. If the film has no voice at all, the subtitle remains.

What is struck out with `~~ ~~` is acted: the typewriter types it and crosses it out, the hand reconsiders, the phone deletes it without sending it.

## Audio

```json
"audio": {
  "music": { "mood": "cold-strings", "volume": -2 },
  "ambience": "corridor",
  "ambienceVolume": -4,
  "effects": 0.8
}
```

- `music`: one of the seven moods, `false`, or your own track: `{ "file": "asset:mi-tema", "from": 12, "volume": 0 }`. The moods are composed for each film: the harmony changes with the scenes and the music stops before the last line. Your own track is ducked under the voice and goes quiet at the same moment.
- `ambience`: the bed of the place, `false`, or the one that belongs to the template.
- `effects`: sounds of the template: `true`, `false` or a level from 0 to 2.

Everything is mixed to −14 LUFS, and the finished file stays under a true peak of −1 dB. Change it in `config/brand.json`.

## Overlays

Up to three pictures laid over the finished frame of any template:

```json
"overlays": [
  "asset:window-light",
  { "asset": "asset:coffee-ring", "place": [0.8, 0.82, 0.42], "turn": 20 },
  { "asset": "asset:snow", "amount": 0.6, "motion": "fall" }
]
```

`blend` is `screen` (light, dust), `multiply` (stains, shade), `soft` (the grain of a surface) or `over` (an object). `motion` is `still`, `jitter`, `drift`, `rise` or `fall`. `place` is x, y and width as fractions of the frame, for an object that stands somewhere. Every asset of the library already knows how it wants to be used. If an overlay makes the words hard to read, the film is rejected.

## Several stories

```json
{
  "title": "Semana del 4 de enero de 2027",
  "defaults": { "duration": { "max": 25 }, "facebook": { "hashtags": ["microrrelato"] } },
  "stories": [ { "id": "..." }, { "id": "..." } ]
}
```

`defaults` are shared by all; whatever a story says wins. `audio`, `facebook`, `options`, `duration` and `subtitles` are merged field by field.

## Longer films

12 to 25 seconds is the default. For more: `"duration": { "max": 60 }`, up to 90, and more scenes. Silences stretch to fill `target`, but only as far as the rhythm allows.

## Your own voice

Record one file per line and put them in `recordings/<id of the story>/1.wav`, `2.wav`… (WAV, MP3, M4A, OGG or FLAC; a phone will do). Then write `"narration": "propia"`. Lines without words do not need a file, but they count: the third line is always `3`. The timing of each word is worked out from the recording. No AI label is needed for your voice.

## What the checks look at

| When | What |
|---|---|
| Before filming | format; fonts, pictures and sounds exist and can be decoded; hook of nine words, complete in two seconds; length of each line; reading speed (15 characters per second at most) and minimum time of each line; time for the last line; subtitles in step with the voice; Spanish punctuation; characters without a glyph; clichés, requests for engagement, borrowed quotations; repeated ids, echoes of earlier stories, repeated templates |
| Looking at still frames | every line is visible, readable (contrast), inside the safe area of Facebook and Instagram, not cut off and not too small; the signature is there |
| The finished file | every frame decodes; 1080×1920, 30 constant frames per second, H.264, AAC 48 kHz; length; index at the front; black, blank or frozen stretches; movement; silence; loudness, true peak and clipping; the voice above the music; the seam of a loop |

Measurements never say that a film is good. The report keeps `technical` and `artistic` apart, and `artistic` starts empty.
