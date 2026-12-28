# Troubleshooting

`./reels doctor` checks the computer and says what is missing; `./reels smoke` proves that a film comes out. Every message has a remedy after the arrow.

## Installing

| What you see | What to do |
|---|---|
| `this folder is read-only` | copy the project to a folder of yours and install there |
| Node could not be downloaded | the network must allow `nodejs.org` or `registry.npmjs.org`; or install Node 22 by hand |
| `npm could not install the packages` | the network must allow `registry.npmjs.org`. Behind a proxy: `export HTTPS_PROXY=http://host:port` before `./install.sh` |
| `no complete FFmpeg could be installed` | put your own in `.env`: `FFMPEG_PATH` and `FFPROBE_PATH`. It needs `libx264`, `ebur128` and `sidechaincompress` |
| `no browser that can draw the films` | see [Browser](#browser) |
| It worked, and stopped working after moving the folder | run `./install.sh` again: it keeps what is good and corrects the paths |
| A voice could not be downloaded | films without voice work. The voices come from `huggingface.co` or, if it is closed, from the releases of `k2-fsa/sherpa-onnx` on GitHub. You can also copy the `.onnx` and `.onnx.json` files to `voices/` by hand |
| `the optional voice packages are not installed` | `npm install --include=optional`. On systems without them (Alpine Linux, for example) use films without voice, or your own recordings |

`./install.sh` can be repeated without risk. To start from zero: `rm -rf node_modules .cache .env` and run it again.

## Addresses the installer needs

If your computer filters the network, allow these. After installing, filming needs none.

| Address | For | If it is closed |
|---|---|---|
| `registry.npmjs.org` | packages, and Node, FFmpeg and Chromium as a reserve | nothing can be installed |
| `nodejs.org` | Node, only if there is none | it is taken from the npm registry |
| `remotion.media` | Chrome Headless Shell | the Chrome of the computer is used, or one from the npm registry |
| `github.com`, `objects.githubusercontent.com`, `release-assets.githubusercontent.com` | FFmpeg, voices, and the reserve browser on ARM | FFmpeg is taken from the npm registry |
| `huggingface.co` | voices | they are taken from GitHub |

## Cloud computers for agents

The installer, a small film and every test have been run on bare Debian 13 and Ubuntu 24.04 (also on ARM processors), as a user without administrator rights and with no Node, FFmpeg or browser; and on macOS, on Windows and in Docker. They have not been run on a Dot's computer itself. Such machines often have a read-only system, filtered network and no graphics card, and may be restored to an earlier state after a pause. The project was made for them:

- nothing is installed outside this folder, and temporary files stay in `.cache/tmp`. It takes between 1.3 and 1.7 GB; without voices (`./install.sh --no-voice`), 170 MB less;
- keep the project in a folder that survives, and copy `content/`, `editorial/` and what you want of `out/` to wherever your files are kept;
- if the machine asks for permission for each installation, ask once for `./install.sh`;
- if the terminal is closed after some minutes, run long batches in the background: `nohup ./reels batch --input content/week.json --json > out/batch.json 2> out/batch.log &`, and read `out/index.json`. A batch that was cut continues where it was when it is repeated;
- a private repository often cannot be cloned from there. Use a public one, or upload the project as an archive.

What cannot be solved from here: a computer that forbids running downloaded programs (then Node, FFmpeg and a browser must already be there), or that closes the npm registry.

## Browser

The films are drawn by a browser without a window, with WebGL2. The graphics card is optional.

| What you see | What to do |
|---|---|
| `the browser opens but offers no WebGL2` | try `--gl swangle`, `--gl egl` or `--gl angle-egl`; when one works, write it in `.env` as `REELS_GL=swangle` |
| `error while loading shared libraries: libnss3.so` (or another) | the system lacks the libraries of a browser. Without administrator rights: `./reels setup` falls back to a Chromium that brings the few it needs. With them: `npx playwright install-deps chromium` |
| It stops with `Target closed` or `Page crashed` | memory. Add `--concurrency 1`; close other programs |
| You have a good Chrome elsewhere | `REELS_BROWSER=/path/to/chrome` in `.env` |

## Filming

| What you see | What to do |
|---|---|
| It is slow | it is drawing every frame without a graphics card: 5 to 9 minutes on two good cores, several times as much on slow shared machines. `--concurrency 4` uses more cores if there is memory (about 1 GB each). `--draft` films at half size, a quarter of the work |
| The disk is filling up | finished films are about 35 MB each and are never deleted: move or delete the folders of `out/ready` you no longer need. `.cache/film` can be emptied at any time |
| A film stops half way | repeat the command. If the text did not change, what was finished is not drawn again |
| `"asset:x" was not found` | the message suggests the closest name. `./reels assets` lists them |
| `the hook is complete at 2.6 s` | shorten the hook; the limit is not negotiable for whoever is scrolling |
| `fastest line: 17 characters per second` | give that scene `"seconds"` or `"pause"`, or cut words |
| `sounds like "..." in another-film` | you already told that story. Change it, or keep it only if the echo is on purpose |
| `contrast` fails after the corrections | the picture is too bright or too busy where the words stand: another picture, `"place": "low"`, or a lighter overlay |
| `the voice engine stopped` | memory: it needs up to 750 MB for a few seconds, and gives them back before filming. Close other programs and repeat, or use films without voice |
| The voice says a word badly | write in `narration` how it should sound, and keep `text` as it should be read |
| You want to see a rejected film | `--force`. Only to look at it |

## Windows and macOS

`install.sh` is for Linux and macOS. On Windows: install Node 22 from nodejs.org, then `npm ci`, `npm run setup` and `npm run smoke`; all commands work through `npm run`.
