# Library

<!-- Written by `npm run docs` from assets/library.json. Do not edit by hand. -->

Everything in `assets/` may be published and redistributed with the project. The origin and terms of each file are in [`assets/library.json`](../assets/library.json).

- **Use it** as `"asset:<id>"`: in `image` (backgrounds, illustrations, textures), in `overlays` (overlays, particles, textures, elements), in `sound` and in `audio.music`.
- **Add to it** by dropping a file in its folder; it can be used at once. Then record where it comes from, or the checks will keep asking:

```bash
npm run assets:add -- --file ~/fotos/patio.jpg --kind background --source "own photograph" --license "own work" --tags patio,verano
npm run assets -- --check     # every file readable, licensed and with its own id
```

- **Pictures** work best at 1296×2304 or larger, vertical, with nothing important under the words. A grey `<name>.depth.png` beside a picture (white = near, black = far) lets the camera move inside it; without one the engine supposes that the foot of the picture is near and the top is far.
- **Never add** stock footage, music, pictures or fonts whose licence does not allow commercial use and redistribution, nor anything of which the origin is unknown.
- **Make more** of the same kind: `tools/imagery/surfaces.py` (textures, overlays, particles, elements; needs numpy and OpenCV), `tools/imagery/scenes.py` (photographic sets; needs Blender's `bpy`) and `tools/library.ts` (sounds, music, drawings).

## Backgrounds

| | |
|---|---|
| `asset:bench-fog` | A park bench in the fog (with depth) |
| `asset:boat-dawn` | A rowing boat tied to a post at dawn (with depth) |
| `asset:door-shore` | A door standing alone on the shore (with depth) |
| `asset:lost-aisle` | An endless aisle of labelled shelves (with depth) |
| `asset:lost-bell` | The bell on that counter (with depth) |
| `asset:lost-counter` | The counter of a lost property office (with depth) |
| `asset:phone-close` | The telephone, close (with depth) |
| `asset:phone-hall` | A hallway with a telephone on a small table (with depth) |
| `asset:phone-lit` | The same telephone in the light of a door that has opened (with depth) |
| `asset:slide-beach` | A beach with toys and the shadow of whoever takes the photograph (with depth) |
| `asset:slide-birthday` | A birthday cake and the shadow of whoever takes the photograph (with depth) |
| `asset:slide-snow` | A snowman and the shadow of whoever takes the photograph (with depth) |
| `asset:stairwell` | A stairwell with one lit window (with depth) |
| `asset:swing-fog` | An empty swing in the fog (with depth) |

## Textures

| | |
|---|---|
| `asset:blackboard` | A badly wiped blackboard |
| `asset:concrete` | Concrete |
| `asset:linen` | Woven linen |
| `asset:newsprint` | Newspaper, with the other side showing through |
| `asset:paper-rag` | Rag paper |
| `asset:plaster` | A cracked plaster wall |

## Illustrations

| | |
|---|---|
| `asset:ink-bedroom` | A visit at the bedside |
| `asset:ink-bench` | Two people on a park bench |
| `asset:ink-head` | A head built like a block of flats |
| `asset:ink-island` | Company on a very small island |
| `asset:ink-landing` | Someone at the door of a flat |
| `asset:ink-office` | A counter with its clerk |

## Fonts

- **Abril Fatface** — TypeTogether, OFL-1.1
- **Cormorant** — Catharsis Fonts (Christian Thalmann), OFL-1.1
- **Ibarra Real Nova** — José María Ribagorda, Octavio Pardo, OFL-1.1
- **IBM Plex Mono** — IBM, OFL-1.1
- **IM Fell DW Pica** — Igino Marini, OFL-1.1
- **Inter** — Rasmus Andersson, OFL-1.1
- **Old Standard TT** — Alexey Kryukov, OFL-1.1
- **Special Elite** — Astigmatic, Apache-2.0

## Music

| | |
|---|---|
| `asset:chamber` | muted string chorale with single piano notes |
| `asset:cold-strings` | low drone, unsettled muted strings, glass harmonics |
| `asset:crooked-waltz` | pizzicato and celesta waltz with wrong notes |
| `asset:duet` | two pianos, left asks and right answers, until it does not |
| `asset:felt-piano` | solo felt piano, slow broken chords, tape wow |
| `asset:limping-march` | plucked bass and dry piano march with a late third step |
| `asset:pulse` | obsessive repeated piano note, glass, stops dead at the turn |

## Sounds

| | |
|---|---|
| `asset:beam` | the lamp of a lighthouse turning |
| `asset:breath-in` | someone about to speak |
| `asset:car-pass` | a car going by in the rain |
| `asset:chair-scrape` | a chair on tiles |
| `asset:city` | a city from a rooftop |
| `asset:clock` | a wall clock |
| `asset:corridor` | hum of an empty corridor |
| `asset:cutlery` | cutlery |
| `asset:door-close` | a door closing |
| `asset:door-open` | a door opening |
| `asset:doorbell` | a two-tone doorbell |
| `asset:drawer` | a metal filing drawer |
| `asset:flame` | a small flame |
| `asset:footstep` | one step on a hard floor |
| `asset:gallery` | the air of a museum |
| `asset:glass-clink` | two glasses |
| `asset:glass-squeak` | a finger on wet glass |
| `asset:heel` | a heel on marble |
| `asset:knock` | three knocks on a door |
| `asset:low-hit` | a low, soft blow |
| `asset:match-strike` | a match catching |
| `asset:message-in` | a message arrives |
| `asset:message-out` | a message is sent |
| `asset:neon-buzz` | neon tube humming |
| `asset:neon-strike` | neon tube lighting up |
| `asset:night` | a quiet street at night |
| `asset:paper-fold` | a sheet being folded |
| `asset:paper-slide` | paper sliding on a table |
| `asset:paper-tear` | paper torn off |
| `asset:party` | guests behind a door |
| `asset:pen` | fountain pen on paper |
| `asset:pencil` | pencil on paper |
| `asset:phone-line` | an open telephone line |
| `asset:phone-pickup` | the receiver being lifted |
| `asset:phone-ring` | an old telephone ringing |
| `asset:plate` | a plate set on a table |
| `asset:projector` | film projector running |
| `asset:puff` | a flame blown out |
| `asset:rain` | rain against a window |
| `asset:receipt-print` | a receipt being printed |
| `asset:room-tone` | the silence of a room |
| `asset:scanner-beep` | supermarket till |
| `asset:sea` | waves at night |
| `asset:service-bell` | the bell of a counter |
| `asset:shutter` | a camera shutter |
| `asset:slide-change` | slide projector, next picture |
| `asset:splice` | a splice passing the gate |
| `asset:stairs` | steps on a wooden staircase |
| `asset:supermarket` | fridges and distant tills |
| `asset:switch-off` | a sign going dark |
| `asset:tap` | a finger on a screen |
| `asset:train` | inside a night train |
| `asset:type-bell` | typewriter, bell at the margin |
| `asset:type-key` | typewriter, one key |
| `asset:type-return` | typewriter, carriage return |
| `asset:type-space` | typewriter, space bar |
| `asset:type-x` | typewriter, striking out |
| `asset:vibrate` | a telephone vibrating on wood |
| `asset:village-bell` | a church bell far away |
| `asset:washing-machine` | a washing machine through the wall |
| `asset:wind` | wind between trees |
| `asset:wood-knock` | old wood settling |

## Overlays

| | |
|---|---|
| `asset:film-damage` | Dust, hairs and scratches of an old print |
| `asset:leaf-shade` | The shade of a tree |
| `asset:light-leak-amber` | Amber light through the back of a camera |
| `asset:light-leak-rose` | Rose light through the back of a camera |
| `asset:wet-glass` | Drops on a window |
| `asset:window-light` | Afternoon light through a window |
| `asset:worn-edges` | The edges of a photograph kept in a wallet |

## Particles

| | |
|---|---|
| `asset:ash` | Falling ash |
| `asset:bokeh` | Street lamps out of focus |
| `asset:dust-motes` | Dust floating in the light |
| `asset:embers` | Sparks going up |
| `asset:snow` | Falling snow |

## Elements

| | |
|---|---|
| `asset:adhesive-tape` | Yellowed adhesive tape |
| `asset:coffee-ring` | The ring a cup leaves |
| `asset:ink-blots` | Spilt ink |
| `asset:postmark` | A postmark that belongs to no post office |
| `asset:pressed-fern` | A fern dried between two pages |
| `asset:thumbprint` | A thumbprint |

## Made by the engine

These need no file and are used by their plain name.

- **Music**, composed for each film so that it breathes and stops with the story: `felt-piano` (solo felt piano, slow broken chords, tape wow); `cold-strings` (low drone, unsettled muted strings, glass harmonics); `pulse` (obsessive repeated piano note, glass, stops dead at the turn); `chamber` (muted string chorale with single piano notes); `duet` (two pianos, left asks and right answers, until it does not); `crooked-waltz` (pizzicato and celesta waltz with wrong notes); `limping-march` (plucked bass and dry piano march with a late third step)
- **Ambience** (`audio.ambience`): `room-tone`, `rain`, `sea`, `city`, `corridor`, `gallery`, `projector`, `train`, `clock`, `wind`, `night`, `party`, `supermarket`, `phone-line`
- **Sounds** (`sound` in a scene): `room-tone`, `village-bell`, `wood-knock`, `match-strike`, `flame`, `puff`, `type-key`, `type-space`, `type-x`, `type-return`, `type-bell`, `rain`, `glass-squeak`, `car-pass`, `sea`, `beam`, `neon-buzz`, `neon-strike`, `switch-off`, `city`, `corridor`, `footstep`, `paper-fold`, `gallery`, `heel`, `projector`, `splice`, `pencil`, `paper-slide`, `train`, `clock`, `wind`, `night`, `party`, `supermarket`, `phone-line`, `phone-ring`, `phone-pickup`, `slide-change`, `shutter`, `pen`, `message-in`, `message-out`, `tap`, `vibrate`, `scanner-beep`, `receipt-print`, `paper-tear`, `doorbell`, `door-open`, `door-close`, `knock`, `plate`, `cutlery`, `glass-clink`, `chair-scrape`, `service-bell`, `washing-machine`, `drawer`, `stairs`, `low-hit`, `breath-in`

## Vocabulary

- **Themes**: `human-nature`, `psychology`, `philosophy`, `nostalgia`, `relationships`, `existentialism`, `satire`, `dark-humor`, `absurdity`, `aging`, `childhood`, `mortality`
- **Emotions**: `identification`, `nostalgia`, `surprise`, `laughter`, `curiosity`, `discomfort`, `reflection`, `empathy`, `realization`
- **Styles**: `cinematic-photography`, `analog-photography`, `childhood-scene`, `dark-comedy`, `editorial-illustration`, `surreal`, `cartoon`, `minimal-typography`, `handwritten`, `typewriter`, `psychological-symbolism`, `documentary`, `conversation`, `visual-metaphor`, `narrative-twist`
- **Camera**: `still`, `push-in`, `pull-out`, `pan-left`, `pan-right`, `tilt-up`, `tilt-down`, `drift`
- **Transitions**: `cut`, `dissolve`, `dip`, `light`, `focus`
