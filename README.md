# Literary Reels

A small film studio for a Spanish-language author. It turns very short stories, written as JSON, into finished vertical films: 1080×1920, 12 to 25 seconds, with image, music, voice, subtitles, signature, cover, post text and a quality report. Made to be operated by an autonomous agent, and equally usable by a person with a terminal.

Everything runs on your computer. No accounts, no paid services, no stock footage, no limits.

![One frame of each template](docs/templates.jpg)

- **22 film sets**, not backgrounds: a slide projector that goes back to a photograph, a phone where someone types and thinks better of it, a till receipt that charges for a life, a head cut open like a block of flats, a letter written by hand.
- **Original sound.** Music composed for each film, ambience, 62 effects and seven Spanish voices, all made here.
- **Quality control** with about forty checks per film. What is technical is corrected automatically; what is not is rejected with a reason.
- **Memory.** Every story, publication and number is kept, to avoid repeating and to learn. It does not draw conclusions from little data.

## Start

```bash
./install.sh                                         # Linux and macOS, without administrator rights
./reels render --input examples/minimal.json         # the first film, in out/ready/
```

The covers of the ten demonstration films ([stories](content/demos.json), `npm run demos` to make them again):

![Covers of the ten demonstration films](docs/demos.jpg)

On Windows: install [Node 22](https://nodejs.org), then `npm ci`, `npm run setup` and `npm run render -- --input examples/minimal.json`.

**Agents: read [AGENT.md](AGENT.md).** It is the complete manual, from installing to statistics.

## Everyday commands

```bash
npm run validate  -- --input story.json              # format, texts, pictures, timing: one second
npm run preview   -- --input story.json              # a contact sheet, without filming
npm run render    -- --input story.json              # one film
npm run batch     -- --input weekly-calendar.json    # many; what is finished is skipped
npm run retry                                        # only what failed
npm run templates                                    # the sets and their options
npm run assets                                       # the library
npm run export    -- --format csv --out posts.csv    # texts, hashtags and files, ready to publish
npm run stats     -- --input metrics.csv             # numbers from Meta
npm run recommend
npx reels --help
```

A film of 12 to 25 seconds takes 5 to 9 minutes on two good processor cores without a graphics card, and several times as much on slow shared machines.

## A story

```json
{
  "id": "abrigate",
  "title": "Abrígate",
  "theme": "relationships",
  "emotion": ["empathy", "identification"],
  "template": "chat",
  "hook": { "text": "Papá, me voy mañana.", "from": "yo" },
  "scenes": [
    { "text": "No sé cuándo volveré.", "from": "yo" },
    { "from": "Papá", "animation": "hesitate", "seconds": 2.6 },
    { "text": "Vale.", "from": "Papá" },
    { "from": "Papá", "animation": "hesitate", "seconds": 3.4 }
  ],
  "close": { "text": "Abrígate.", "from": "Papá" },
  "audio": { "music": "duet" }
}
```

## Documents

| | |
|---|---|
| [AGENT.md](AGENT.md) | how to work: installing, writing, filming, judging, learning |
| [docs/STORY_FORMAT.md](docs/STORY_FORMAT.md) | every field, with [JSON Schema](docs/story.schema.json) and [examples](examples) |
| [docs/TEMPLATES.md](docs/TEMPLATES.md) | the 22 sets, their limits and options |
| [docs/ASSETS.md](docs/ASSETS.md) | the library, and how to add to it |
| [docs/VOICES.md](docs/VOICES.md) | the voices, how they were chosen, how to use your own |
| [docs/EDITORIAL.md](docs/EDITORIAL.md) | history, statistics, recommendations, calendar |
| [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) | problems, networks, computers with restrictions |
| [docs/DESIGN.md](docs/DESIGN.md) | how a frame is made, how to add a template |

## What it does not do

It does not publish, does not touch any account, and does not decide whether a film is good. It never presents a generated text as an excerpt from a published book, and it rejects quotations attributed to real people.

## Licences

The films are yours. The code, stories, pictures, music and sounds of this repository were made for it and belong to its owner; no licence has been granted to third parties. What comes from others is listed in [THIRD_PARTY.md](THIRD_PARTY.md); the one to know is **Remotion**, free for individuals and for companies of up to three people.
