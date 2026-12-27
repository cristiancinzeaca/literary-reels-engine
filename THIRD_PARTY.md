# What comes from others

| Component | Use | Licence |
|---|---|---|
| [Remotion](https://www.remotion.dev) 4 | drives the browser and assembles the frames | [Remotion License](https://www.remotion.dev/license): free for individuals and companies of up to 3 people; larger companies need a paid licence |
| [React](https://react.dev), [zod](https://zod.dev), [tsx](https://tsx.is) | interface, validation, execution | MIT |
| [FFmpeg](https://ffmpeg.org) | encoding, mixing, measuring. Installed separately, not included | LGPL / GPL |
| [ONNX Runtime](https://onnxruntime.ai) | runs the voices | MIT |
| [eSpeak NG](https://github.com/espeak-ng/espeak-ng), through `@echogarden/espeak-ng-emscripten` | turns Spanish spelling into sounds. Optional dependency | GPL-3.0 |
| Voices from [Piper](https://github.com/rhasspy/piper) | narration. Downloaded at installation, not included | data under CC0 (davefx) and CC BY 3.0 (Sharvard corpus: Aubanel, García Lecumberri, Cooke) |
| Chrome Headless Shell or Chromium | draws the frames. Downloaded at installation, not included | BSD and others |

## Fonts, included in `assets/fonts`

| Font | Author | Licence |
|---|---|---|
| Ibarra Real Nova | José María Ribagorda, Octavio Pardo | SIL OFL 1.1 |
| Cormorant | Christian Thalmann, Catharsis Fonts | SIL OFL 1.1 |
| IM Fell DW Pica | Igino Marini | SIL OFL 1.1 |
| Old Standard TT | Alexey Kryukov | SIL OFL 1.1 |
| Abril Fatface | TypeTogether | SIL OFL 1.1 |
| IBM Plex Mono | IBM | SIL OFL 1.1 |
| Inter | Rasmus Andersson | SIL OFL 1.1 |
| Special Elite | Astigmatic | Apache 2.0 |

Their complete licences are in `assets/fonts/licenses`.

Everything else in `assets/` was made for this project with the tools in `tools/` and the engine itself. The origin of each file is in `assets/library.json`.
