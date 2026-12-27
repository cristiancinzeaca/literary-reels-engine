# Voices

The narration is made on this computer with [Piper](https://github.com/rhasspy/piper) models, read by ONNX Runtime from Node. It is free, has no limits and needs no connection once installed.

## Which ones, and why

Five Spanish models were compared with the same sentences. A speech recogniser (Whisper) wrote down what it heard, and the result was compared with the text.

| Model | Accent | Licence of the data | Verdict |
|---|---|---|---|
| `es_ES-sharvard-medium` | Spain, a man and a woman | CC BY 3.0 | the clearest. **Used** |
| `es_ES-davefx-medium` | Spain, a man | CC0 | clear, warm when it speaks slowly. **Used** |
| `es_AR-daniela-high` | Argentina, a woman | CC BY-SA 4.0 | more words misheard |
| `es_MX-claude-high` | Mexico, a woman | Apache 2.0 | more words misheard |
| `es_MX-ald-medium` | Mexico, a man | Unlicense | more words misheard |

A recogniser measures clarity, not charm. Listen (`npm run listen`) before deciding.

## The cast

They are defined in `config/brand.json` with pace, pitch and room.

| Voice | Character |
|---|---|
| `narrador` | close, dry, unhurried. The default |
| `narradora` | a woman, close |
| `cliente` | a man in a room |
| `funcionario` | an official who has seen everything |
| `dios` | deep, in a cathedral |
| `abuela` | old, on the telephone, a little unsteady |
| `cajera` | a woman at a till |
| `propia` | your own recordings ([how](STORY_FORMAT.md#your-own-voice)) |

To add another: `npm run setup -- --voice es_MX-ald-medium`, then a new entry in `config/brand.json`:

```json
"camarero": { "engine": "piper", "model": "es_MX-ald-medium", "rate": 0.9, "pitch": -1, "space": "room", "tremor": 0, "gainDb": 0 }
```

`rate` 1 is the natural pace of the model; `pitch` is in semitones; `space` is `close`, `room`, `cathedral` or `telephone`; `tremor` from 0 to 1 adds age.

## When a word sounds wrong

Write it in `text` as it must be read and in `narration` as it must sound: `{ "text": "KO", "narration": "cao" }`. Another `seed` gives another take.

## Attribution

The `sharvard` voice is built on the Sharvard corpus (Aubanel, García Lecumberri and Cooke), CC BY 3.0, [datashare.ed.ac.uk/handle/10283/574](https://datashare.ed.ac.uk/handle/10283/574). Mention it where you keep the credits of the page.

## Labels

Meta asks for its AI label on realistic synthetic voices. The report of each film says when it is needed (`aiLabel`). Films without a voice, or with yours, do not need it for this reason.
