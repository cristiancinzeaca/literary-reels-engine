# Templates

<!-- Written by `npm run docs` from src/core/templates*.ts. Do not edit by hand. -->

22 sets. Each one is a place or an object with its own light, movement and sounds, not a background. The same information as JSON: `npm run -s templates -- --json`.

![One frame of each template](templates.jpg)

| Template | What it is | Best themes | Characters: hook / scene / close | Picture |
|---|---|---|---|---|
| [`sunlit-room`](#sunlit-room) | La habitación | nostalgia, relationships, philosophy | 52 / 46 / 40 | – |
| [`match`](#match) | La cerilla | existentialism, dark-humor, philosophy | 44 / 48 / 40 | – |
| [`typewriter`](#typewriter) | La máquina de escribir | dark-humor, psychology, relationships, satire | 44 / 66 / 44 | – |
| [`fogged-window`](#fogged-window) | El vaho | relationships, nostalgia, psychology | 40 / 40 / 34 | – |
| [`lighthouse`](#lighthouse) | El faro | existentialism, philosophy, nostalgia | 46 / 50 / 40 | – |
| [`rooftop-sign`](#rooftop-sign) | El letrero de la azotea | satire, relationships, dark-humor | 34 / 32 / 30 | – |
| [`corridor`](#corridor) | El pasillo | psychology, existentialism, dark-humor | 40 / 44 / 36 | – |
| [`inkblot`](#inkblot) | La lámina | psychology, dark-humor, satire | 40 / 56 / 44 | – |
| [`museum-label`](#museum-label) | La cartela | satire, philosophy, dark-humor | 48 / 60 / 44 | – |
| [`intertitle`](#intertitle) | El intertítulo | satire, dark-humor, relationships | 48 / 70 / 48 | – |
| [`classifieds`](#classifieds) | Los anuncios por palabras | satire, dark-humor, relationships | 34 / 64 / 48 | – |
| [`night-train`](#night-train) | El tren | nostalgia, relationships, philosophy | 46 / 48 / 40 | – |
| [`photograph`](#photograph) | La fotografía | existentialism, nostalgia, mortality, philosophy | 48 / 60 / 44 | needed |
| [`slides`](#slides) | Las diapositivas | nostalgia, childhood, aging | 44 / 50 / 34 | needed |
| [`chat`](#chat) | La conversación | relationships, human-nature, satire, aging | 48 / 70 / 48 | – |
| [`cartoon`](#cartoon) | La viñeta | dark-humor, satire, absurdity, mortality | 40 / 48 / 48 | – |
| [`head-house`](#head-house) | La cabeza por dentro | psychology, absurdity, human-nature | 40 / 44 / 34 | – |
| [`receipt`](#receipt) | El tique | satire, human-nature, aging, relationships | 30 / 42 / 40 | – |
| [`letter`](#letter) | La carta a mano | relationships, nostalgia, aging, childhood | 24 / 34 / 36 | – |
| [`blank-page`](#blank-page) | La página en blanco | psychology, human-nature, relationships, existentialism | 40 / 44 / 32 | – |
| [`engraving`](#engraving) | El grabado | philosophy, absurdity, existentialism, human-nature | 44 / 54 / 40 | needed |
| [`table`](#table) | La mesa | nostalgia, aging, relationships, mortality | 40 / 44 / 46 | – |

## Choosing

Leave `template` out and the engine picks one that suits the theme and the style and has not been used lately. These are the sets and moods it considers:

| Theme | Templates | Music |
|---|---|---|
| human-nature | `blank-page`, `receipt`, `museum-label`, `cartoon`, `engraving` | `pulse`, `crooked-waltz` |
| psychology | `head-house`, `inkblot`, `blank-page`, `corridor`, `typewriter` | `pulse`, `cold-strings` |
| philosophy | `lighthouse`, `sunlit-room`, `match`, `engraving`, `museum-label` | `chamber`, `cold-strings` |
| nostalgia | `slides`, `sunlit-room`, `night-train`, `letter`, `table`, `photograph` | `felt-piano`, `chamber` |
| relationships | `chat`, `letter`, `fogged-window`, `rooftop-sign`, `table` | `duet`, `felt-piano` |
| existentialism | `match`, `photograph`, `corridor`, `lighthouse`, `engraving` | `cold-strings`, `pulse` |
| satire | `receipt`, `cartoon`, `museum-label`, `classifieds`, `intertitle`, `rooftop-sign` | `crooked-waltz`, `limping-march` |
| dark-humor | `cartoon`, `typewriter`, `intertitle`, `inkblot`, `classifieds`, `match` | `limping-march`, `crooked-waltz` |
| absurdity | `cartoon`, `engraving`, `head-house`, `classifieds`, `inkblot` | `crooked-waltz`, `limping-march` |
| aging | `table`, `sunlit-room`, `letter`, `typewriter`, `slides` | `felt-piano`, `duet` |
| childhood | `slides`, `letter`, `night-train`, `photograph` | `felt-piano`, `chamber` |
| mortality | `cartoon`, `match`, `table`, `photograph`, `intertitle` | `cold-strings`, `limping-march` |

## sunlit-room

**La habitación.** A day passes in seconds: sunlight from a high window crosses the wall and reads the lines one by one until it reaches an empty chair.

- Themes: nostalgia, relationships, philosophy
- Emotions: nostalgia, empathy, reflection
- Styles: visual-metaphor, cinematic-photography
- Up to 6 scenes; read by a voice unless `"narration": false`

| Option | Values | Default | |
|---|---|---|---|
| `chair` | "empty" \| "wobble" \| "none" | `empty` | wobble = the chair rocks by itself when the close arrives |
| `dado` | hex colour | `#5d7a72` | painted lower band of the wall |

```json
{
  "id": "g-sunlit-room",
  "theme": "nostalgia",
  "emotion": "nostalgia",
  "template": "sunlit-room",
  "hook": "Nadie se sienta en la silla del abuelo.",
  "scenes": [
    "Al principio, por respeto.",
    "Luego, por costumbre.",
    "Ahora, porque cojea."
  ],
  "close": "Como él.",
  "options": {
    "chair": "wobble"
  }
}
```

## match

**La cerilla.** A match is struck in the dark. The wall is legible only while the flame lasts. A line that is heard and not written becomes a voice in the dark, with film subtitles.

- Themes: existentialism, dark-humor, philosophy
- Emotions: surprise, curiosity, laughter
- Styles: visual-metaphor, narrative-twist, conversation
- Up to 6 scenes; loops without a visible cut; read by a voice unless `"narration": false`

| Option | Values | Default | |
|---|---|---|---|
| `wall` | "plaster" \| "brick" | `plaster` | surface the words are painted on |

```json
{
  "id": "g-match",
  "theme": "existentialism",
  "emotion": "surprise",
  "template": "match",
  "hook": "—¿Hay alguien ahí?",
  "scenes": [
    {
      "narration": "Depende. ¿Quién lo pregunta?",
      "voice": "dios"
    },
    "—Un ateo."
  ],
  "close": {
    "narration": "Entonces, no.",
    "voice": "dios"
  }
}
```

## typewriter

**La máquina de escribir.** A letter is typed live. ~~struck words~~ are really typed, regretted and crossed out with x’s: the correction tells the truth.

- Themes: dark-humor, psychology, relationships, satire
- Emotions: empathy, laughter, discomfort
- Styles: typewriter, dark-comedy
- Up to 6 scenes; silent unless `"narration": true`

| Option | Values | Default | |
|---|---|---|---|
| `heading` | string | ` ` | line already on the page when the film starts, e.g. "Querida hija:" |

```json
{
  "id": "g-typewriter",
  "theme": "dark-humor",
  "emotion": "empathy",
  "template": "typewriter",
  "hook": "Estoy ~~solo~~ muy bien.",
  "scenes": [
    "He hecho ~~cuatro~~ tres amigos.",
    "No hace falta que vengas."
  ],
  "close": "~~Ven.~~",
  "options": {
    "heading": "Querida hija:"
  }
}
```

## fogged-window

**El vaho.** Someone writes with a finger on a fogged window. Rain and city lights behind; the letters start to run.

- Themes: relationships, nostalgia, psychology
- Emotions: nostalgia, empathy
- Styles: handwritten, visual-metaphor
- Up to 5 scenes; loops without a visible cut; read by a voice unless `"narration": false`

| Option | Values | Default | |
|---|---|---|---|
| `city` | "amber" \| "blue" \| "green" | `amber` | colour of the night outside |

```json
{
  "id": "g-fogged-window",
  "theme": "relationships",
  "emotion": "empathy",
  "template": "fogged-window",
  "hook": "Escribí «quédate» en el cristal.",
  "scenes": [
    "Tú ya estabas en la calle.",
    "Lo leíste al revés."
  ],
  "close": "Como todo lo mío."
}
```

## lighthouse

**El faro.** Words hang in the sea fog, invisible until the lighthouse beam sweeps across them.

- Themes: existentialism, philosophy, nostalgia
- Emotions: reflection, realization
- Styles: visual-metaphor, cinematic-photography
- Up to 5 scenes; loops without a visible cut; read by a voice unless `"narration": false`

```json
{
  "id": "g-lighthouse",
  "theme": "philosophy",
  "emotion": "reflection",
  "template": "lighthouse",
  "hook": "El faro no busca a nadie.",
  "scenes": [
    "Solo se niega a apagarse.",
    "Los que buscan son los barcos."
  ],
  "close": "Y a eso lo llamamos guiar."
}
```

## rooftop-sign

**El letrero de la azotea.** A luminous sign on a city rooftop, meant for advertising, confesses instead. Each line of letters flickers on while the windows below go dark.

- Themes: satire, relationships, dark-humor
- Emotions: laughter, identification
- Styles: visual-metaphor, dark-comedy
- Up to 5 scenes; loops without a visible cut; silent unless `"narration": true`

| Option | Values | Default | |
|---|---|---|---|
| `neon` | "red" \| "green" \| "white" \| "amber" | `red` | colour of the tubes |

```json
{
  "id": "g-rooftop-sign",
  "theme": "satire",
  "emotion": "laughter",
  "template": "rooftop-sign",
  "hook": "Sea usted feliz",
  "scenes": [
    "en cómodos plazos.",
    "Sin entrada."
  ],
  "close": "Sin salida."
}
```

## corridor

**El pasillo.** An endless hallway. The lines retreat as you walk towards them, then pass straight through you.

- Themes: psychology, existentialism, dark-humor
- Emotions: discomfort, curiosity, realization
- Styles: psychological-symbolism, surreal
- Up to 6 scenes; loops without a visible cut; read by a voice unless `"narration": false`

| Option | Values | Default | |
|---|---|---|---|
| `doors` | "closed" \| "ajar" | `closed` | ajar = one door in the hallway leaks light |

```json
{
  "id": "g-corridor",
  "theme": "psychology",
  "emotion": "discomfort",
  "template": "corridor",
  "hook": "Llevo años huyendo de mí.",
  "scenes": [
    "Cambié de casa.",
    "Cambié de ciudad.",
    "Ayer abrí la puerta."
  ],
  "close": "Ya estaba yo dentro."
}
```

## inkblot

**La lámina.** An inkblot test. The card folds shut and opens on a new blot for every answer.

- Themes: psychology, dark-humor, satire
- Emotions: curiosity, laughter, discomfort
- Styles: psychological-symbolism, editorial-illustration
- Up to 5 scenes; loops without a visible cut; read by a voice unless `"narration": false`

| Option | Values | Default | |
|---|---|---|---|
| `plate` | string | `Lámina IV` | small label printed on the card |

```json
{
  "id": "g-inkblot",
  "theme": "psychology",
  "emotion": "laughter",
  "template": "inkblot",
  "hook": "—¿Qué ve usted aquí?",
  "scenes": [
    "—Una mancha.",
    "—¿Y aquí?"
  ],
  "close": "—A mi madre, limpiándola."
}
```

## museum-label

**La cartela.** A museum wall. The camera reads the label the way visitors do, and only then looks at the painting.

- Themes: satire, philosophy, dark-humor
- Emotions: laughter, reflection
- Styles: dark-comedy, editorial-illustration
- Up to 5 scenes; read by a voice unless `"narration": false`

| Option | Values | Default | |
|---|---|---|---|
| `painting` | "void" \| "horizon" \| "sitter" | `sitter` | void = an empty frame; horizon = a seascape; sitter = a portrait without a face |

```json
{
  "id": "g-museum-label",
  "theme": "satire",
  "emotion": "laughter",
  "template": "museum-label",
  "hook": "*Hombre que está bien*",
  "scenes": [
    "Óleo sobre negación.",
    "Colección familiar. No se expone."
  ],
  "close": "Se ruega no preguntar.",
  "options": {
    "painting": "sitter"
  }
}
```

## intertitle

**El intertítulo.** A silent film that nobody restored: title cards with gate weave, scratches and splices, and a moon that has seen everything.

- Themes: satire, dark-humor, relationships
- Emotions: laughter, surprise
- Styles: documentary, dark-comedy, conversation
- Up to 6 scenes; loops without a visible cut; silent unless `"narration": true`

| Option | Values | Default | |
|---|---|---|---|
| `studio` | string | ` ` | small imprint at the foot of each card |

```json
{
  "id": "g-intertitle",
  "theme": "dark-humor",
  "emotion": "laughter",
  "template": "intertitle",
  "hook": "—Hasta que la muerte nos separe.",
  "scenes": [
    "Ella miró el reloj.",
    "Pasaron cuarenta años."
  ],
  "close": "La muerte venía con retraso."
}
```

## classifieds

**Los anuncios por palabras.** A macro glide over newsprint. Among the small ads, one tells the truth, and somebody circles it in pencil.

- Themes: satire, dark-humor, relationships
- Emotions: laughter, empathy
- Styles: dark-comedy, visual-metaphor
- Up to 5 scenes; silent unless `"narration": true`

| Option | Values | Default | |
|---|---|---|---|
| `paper` | string | `El Diario de Ayer` | masthead printed above the ads |
| `pencil` | "red" \| "blue" | `red` | colour of the circle |

```json
{
  "id": "g-classifieds",
  "theme": "satire",
  "emotion": "laughter",
  "template": "classifieds",
  "hook": "Se vende alma",
  "scenes": [
    "Poco uso. Un solo dueño.",
    "Incluye conciencia sin estrenar."
  ],
  "close": "Abstenerse intermediarios."
}
```

## night-train

**El tren.** Dusk from a moving train. The telegraph wires rise and fall like breathing and the words stay on the glass while everything else leaves.

- Themes: nostalgia, relationships, philosophy
- Emotions: nostalgia, reflection, empathy
- Styles: cinematic-photography, visual-metaphor
- Up to 5 scenes; loops without a visible cut; read by a voice unless `"narration": false`

```json
{
  "id": "g-night-train",
  "theme": "nostalgia",
  "emotion": "nostalgia",
  "template": "night-train",
  "hook": "Mi madre nunca dijo «te quiero».",
  "scenes": [
    "Decía: «Avisa cuando llegues».",
    "Ayer llegué."
  ],
  "close": "No supe a quién avisar."
}
```

## photograph

**La fotografía.** Cinematic stills with real depth: the camera moves through them, the focus travels, and the words stand inside the space, behind whatever is nearer.

- Themes: existentialism, nostalgia, mortality, philosophy, aging, childhood
- Emotions: surprise, nostalgia, empathy, curiosity
- Styles: cinematic-photography, analog-photography, documentary, narrative-twist, surreal
- Up to 8 scenes; read by a voice unless `"narration": false`; needs at least one picture
- Scene fields it understands: `image`, `camera`, `focus`, `transition`

| Option | Values | Default | |
|---|---|---|---|
| `look` | "cinema" \| "analog" \| "noir" \| "archive" | `cinema` | analog = faded seventies print; noir = black and white; archive = scratched documentary film |
| `place` | "top" \| "middle" \| "low" | `top` | where the words stand |
| `depth` | number 0-1 | `0.6` | strength of the parallax |

```json
{
  "id": "g-photograph",
  "theme": "childhood",
  "emotion": "nostalgia",
  "template": "photograph",
  "hook": {
    "text": "El columpio se mueve.",
    "image": "asset:swing-fog",
    "camera": {
      "from": [
        0.5,
        0.43,
        1.1
      ],
      "to": [
        0.5,
        0.415,
        1.2
      ]
    },
    "focus": 0.6
  },
  "scenes": [
    "No hay viento.",
    "No hay niños."
  ],
  "close": "Solo costumbre.",
  "options": {
    "look": "analog"
  }
}
```

## slides

**Las diapositivas.** The family slide projector: warm bulb, dust in the beam, a clunk between pictures. The camera can go back to a slide and find what nobody saw.

- Themes: nostalgia, childhood, aging
- Emotions: nostalgia, realization, empathy
- Styles: analog-photography, childhood-scene, narrative-twist
- Up to 8 scenes; read by a voice unless `"narration": false`; needs at least one picture
- Scene fields it understands: `image`, `camera`, `focus`, `transition`

| Option | Values | Default | |
|---|---|---|---|
| `place` | "top" \| "middle" \| "low" | `top` | where the words stand |

```json
{
  "id": "g-slides",
  "theme": "nostalgia",
  "emotion": "realization",
  "template": "slides",
  "hook": {
    "text": "Mi padre no sale en ninguna foto.",
    "image": "asset:slide-beach"
  },
  "scenes": [
    {
      "text": "Ni en la nieve.",
      "image": "asset:slide-snow"
    },
    {
      "text": "Las hacía él.",
      "image": "asset:slide-birthday"
    }
  ],
  "close": "Sale en todas."
}
```

## chat

**La conversación.** A phone lit in the dark. Messages are typed, regretted, deleted; the other side writes, stops, writes again. ~~Struck words~~ are typed and never sent.

- Themes: relationships, human-nature, satire, aging
- Emotions: empathy, identification, laughter, curiosity
- Styles: conversation, narrative-twist, dark-comedy
- Up to 9 scenes; silent unless `"narration": true`
- Scene fields it understands: `from`, `animation`
- `animation`: `typing`, `slow`, `instant`, `hesitate`

| Option | Values | Default | |
|---|---|---|---|
| `contact` | string | `Mamá` | name at the top of the conversation |
| `time` | string | `23:47` | clock of the phone and of the first message |
| `seen` | string | `en línea` | line under the name while nobody is typing |

```json
{
  "id": "g-chat",
  "theme": "relationships",
  "emotion": "empathy",
  "template": "chat",
  "hook": {
    "text": "¿Llegaste bien?",
    "from": "Mamá"
  },
  "scenes": [
    {
      "text": "~~No.~~ Sí.",
      "from": "yo"
    },
    {
      "from": "Mamá",
      "seconds": 2.4,
      "animation": "hesitate"
    }
  ],
  "close": {
    "text": "Ya. Te llamo.",
    "from": "Mamá"
  },
  "options": {
    "contact": "Mamá"
  }
}
```

## cartoon

**La viñeta.** A gag cartoon drawn in ink that breathes: two characters, one situation, and a last line that turns it over.

- Themes: dark-humor, satire, absurdity, mortality, human-nature
- Emotions: laughter, surprise, identification
- Styles: cartoon, dark-comedy, conversation
- Up to 8 scenes; silent unless `"narration": true`
- Scene fields it understands: `from`, `animation`
- `animation`: `enter`, `leave`, `close-door`, `turn`, `note`, `ring`, `nod`, `freeze`

| Option | Values | Default | |
|---|---|---|---|
| `scene` | "door" \| "bench" \| "desk" \| "bed" \| "island" | `bench` | door = a landing and a flat, cut open; bench = a park; desk = an office; bed = a bedroom; island = a very small island |
| `a` | "old-man" \| "old-woman" \| "death" \| "doctor" \| "clerk" \| "man" \| "woman" \| "child" | `old-man` | character on the left |
| `b` | same list, or "none" | `death` | character on the right |
| `sign` | string | ` ` | door plate or desk sign, if the scene has one |

```json
{
  "id": "g-cartoon",
  "theme": "mortality",
  "emotion": "laughter",
  "template": "cartoon",
  "hook": {
    "text": "—¿Viene mucho por aquí?",
    "from": "a"
  },
  "scenes": [
    {
      "text": "—Por trabajo.",
      "from": "b"
    },
    {
      "text": "—¿Y hoy?",
      "from": "a"
    }
  ],
  "close": {
    "text": "—Hoy he llegado pronto.",
    "from": "b"
  },
  "options": {
    "scene": "bench",
    "a": "old-man",
    "b": "death"
  }
}
```

## head-house

**La cabeza por dentro.** A head cut open like a block of flats. The camera climbs one floor for each line; in every room something is going on.

- Themes: psychology, absurdity, human-nature
- Emotions: identification, laughter, realization, discomfort
- Styles: psychological-symbolism, editorial-illustration, surreal, narrative-twist
- Up to 6 scenes; read by a voice unless `"narration": false`

| Option | Values | Default | |
|---|---|---|---|
| `rooms` | list of entrance, boiler, washing-machine, furniture, archive, bath, party, empty, door | `["entrance", "boiler", "furniture", "archive", "door"]` | five rooms, from the neck up. Scene 1 shows the whole head; from scene 2 on, one floor each |
| `who` | "none" \| "old-man" \| "old-woman" \| "death" \| "doctor" \| "clerk" \| "man" \| "woman" \| "child" | `none` | who opens when the room is "door" |

```json
{
  "id": "g-head-house",
  "theme": "psychology",
  "emotion": "identification",
  "template": "head-house",
  "hook": "En mi cabeza vive un vecino.",
  "scenes": [
    "De madrugada arrastra muebles.",
    "Repite lo que dije en 2009.",
    "Anoche subí a quejarme."
  ],
  "close": "Me abrió mi madre.",
  "options": {
    "rooms": [
      "entrance",
      "furniture",
      "archive",
      "empty",
      "door"
    ],
    "who": "old-woman"
  }
}
```

## receipt

**El tique.** A till prints the receipt of a life, line by line. Write each line as "CONCEPT | PRICE".

- Themes: satire, human-nature, aging, relationships
- Emotions: laughter, identification, discomfort, realization
- Styles: dark-comedy, visual-metaphor, narrative-twist
- Up to 9 scenes; silent unless `"narration": true`

| Option | Values | Default | |
|---|---|---|---|
| `shop` | string | `GRACIAS POR SU VISITA` | printed at the head of the paper |
| `date` | string | ` ` | second line of the head |

```json
{
  "id": "g-receipt",
  "theme": "satire",
  "emotion": "laughter",
  "template": "receipt",
  "hook": "1 INFANCIA | GRATIS",
  "scenes": [
    "1 BODA | 18.000",
    "1 DIVORCIO | 26.000",
    "2.080 LUNES | SIN DEVOLUCIÓN"
  ],
  "close": "SU CAMBIO | NINGUNO",
  "options": {
    "shop": "GRACIAS POR SU VIDA"
  }
}
```

## letter

**La carta a mano.** A hand writes, live, stroke by stroke. ~~Struck words~~ are written, reconsidered and crossed out.

- Themes: relationships, nostalgia, aging, childhood
- Emotions: empathy, nostalgia, realization
- Styles: handwritten, narrative-twist
- Up to 6 scenes; silent unless `"narration": true`

| Option | Values | Default | |
|---|---|---|---|
| `hand` | "elegant" \| "school" \| "quick" \| "print" | `elegant` | whose handwriting: school = the cursive learnt at six |
| `paper` | "cream" \| "squared" \| "lined" \| "note" | `cream` | note = a page held to the fridge by a magnet |
| `ink` | "blue" \| "black" \| "red" | `blue` |  |
| `layout` | "letter" \| "list" | `letter` | list = one item per line, as in a shopping list |

```json
{
  "id": "g-letter",
  "theme": "relationships",
  "emotion": "realization",
  "template": "letter",
  "hook": "Compra para ~~dos~~ uno.",
  "scenes": [
    "Pan.",
    "~~Leche de avena.~~",
    "~~Sus yogures.~~"
  ],
  "close": "Café. Del que no le gustaba.",
  "options": {
    "hand": "quick",
    "paper": "note",
    "layout": "list"
  }
}
```

## blank-page

**La página en blanco.** Only type on an empty page. The letters behave like somebody who is lying: they tremble, sink, fall or shrink while they say the opposite.

- Themes: psychology, human-nature, relationships, existentialism
- Emotions: identification, laughter, discomfort
- Styles: minimal-typography, psychological-symbolism, dark-comedy
- Up to 7 scenes; loops without a visible cut; silent unless `"narration": true`
- Scene fields it understands: `animation`
- `animation`: `still`, `tremble`, `fall`, `drift`, `sink`, `shrink`, `erase`, `crowd`, `whisper`, `tick`

| Option | Values | Default | |
|---|---|---|---|
| `page` | "white" \| "black" \| "red" | `white` | colour of the page |

```json
{
  "id": "g-blank-page",
  "theme": "psychology",
  "emotion": "identification",
  "template": "blank-page",
  "hook": {
    "text": "Ya lo he superado.",
    "animation": "tremble"
  },
  "scenes": [
    {
      "text": "No llevo la cuenta.",
      "animation": "tick"
    },
    {
      "text": "Han pasado 412 días.",
      "animation": "still"
    }
  ],
  "close": {
    "text": "Y seis horas.",
    "animation": "whisper"
  }
}
```

## engraving

**El grabado.** Any picture becomes a nineteenth-century engraving. The lines are cut while you read, and the light moves over the plate.

- Themes: philosophy, absurdity, existentialism, human-nature
- Emotions: curiosity, reflection, realization
- Styles: editorial-illustration, surreal, visual-metaphor
- Up to 7 scenes; read by a voice unless `"narration": false`; needs at least one picture
- Scene fields it understands: `image`, `camera`, `focus`, `transition`

| Option | Values | Default | |
|---|---|---|---|
| `accent` | hex colour | ` ` | one colour for the light in the picture, e.g. "#c8452c" |
| `place` | "top" \| "low" | `top` | where the caption is printed |

```json
{
  "id": "g-engraving",
  "theme": "philosophy",
  "emotion": "reflection",
  "template": "engraving",
  "hook": {
    "text": "Remé toda la vida.",
    "image": "asset:boat-dawn",
    "camera": "drift"
  },
  "scenes": [
    "Hoy he mirado atrás.",
    "La barca seguía atada."
  ],
  "close": "La había atado yo."
}
```

## table

**La mesa.** A dining table seen from above. The number of places changes from line to line, and that is the whole story.

- Themes: nostalgia, aging, relationships, mortality
- Emotions: empathy, nostalgia, realization
- Styles: visual-metaphor, cinematic-photography, narrative-twist
- Up to 7 scenes; read by a voice unless `"narration": false`

| Option | Values | Default | |
|---|---|---|---|
| `places` | list of numbers | `[8, 6, 4, 2, 1]` | plates on the table in each scene (up to 12) |
| `last` | "plate" \| "child" \| "empty" | `plate` | the plate that arrives in the last scene: child = a small plastic one; empty = laid for somebody who is not there |
| `cloth` | "white" \| "red" \| "wood" | `white` |  |

```json
{
  "id": "g-table",
  "theme": "aging",
  "emotion": "empathy",
  "template": "table",
  "hook": "En 1994 éramos once a la mesa.",
  "scenes": [
    "En 2003, ocho.",
    "En 2016, cuatro.",
    "El año pasado, mi madre cenó sola."
  ],
  "close": "Este año ha comprado un plato de plástico.",
  "options": {
    "places": [
      11,
      8,
      4,
      1,
      2
    ],
    "last": "child"
  }
}
```
