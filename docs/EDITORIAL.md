# Editorial memory

The engine remembers every story it films: its words, template, theme, emotions, voice, dates, posts and numbers. It is one file, `editorial/ledger.json`, written only by real renders (not by `--draft` nor by `--out`). It is private and Git ignores it; keep a copy.

## Recording a publication

```bash
npm run publish:record -- --id abrigate --post-id 123456789 --date 2027-01-05
npm run publish:record -- --id abrigate --url https://www.facebook.com/reel/123456789 --platform facebook
```

This does not publish anything. It notes where the film is, so that its statistics can find it.

## Importing statistics

Export them from the statistics of Meta Business Suite, or write them by hand in a table with the columns of [`examples/metrics-template.csv`](../examples/metrics-template.csv).

```bash
npm run stats -- --input metrics.csv
npm run stats -- --input metrics.csv --map "Mi columna=shares" --date 2027-01-31
```

- CSV (comma, semicolon or tab) or JSON. Spanish and English column names, `1.234`, `1,234`, `3,4 %`, `1:05` and `2,5 mil` are understood. The answer says which columns were understood and which ignored; correct it with `--map "Column=field"`.
- Each row is matched with a film by its `id`, the number of the post, the link, or the text of the description.
- Fields: `views`, `reach`, `shares`, `comments`, `reactions`, `saves`, `watchSeconds`, `averageWatchSeconds`, `retention` (0 to 1), `follows`. For the total number of followers: `--followers 1520 --date 2027-01-31`, or a column `followers` in rows without a film.
- What is missing stays unknown. It is never written as zero.

Meta changes the names of its columns from time to time. If a column is not recognised, `--map` solves it without touching the code.

## Recommendations

```bash
npm run recommend
```

It compares themes, templates, emotions, voice and length by four indicators: shares, new followers and comments per 1,000 people, and share of the film watched. It only speaks when there is enough evidence:

| Requirement | Value |
|---|---|
| Films with usable numbers | 12 |
| Films on each side of a comparison | 4 |
| People reached by a film before it counts | 200 |
| Days between publication and measurement | 3 |
| Chance of the difference being an accident | under 5 %; "moderate" is stricter, because many comparisons are made at once |

Below that it answers "Not enough data", which is the truth, and suggests what has not been tried yet. "Weak" means repeat it before believing it. A difference is not a cause: a film about mothers published on Mother's Day proves little about templates.

The numbers live in `EVIDENCE`, in `src/editorial/recommend.ts`.

## Calendar

```bash
npm run calendar -- --from 2027-01-04 --days 7
npm run calendar -- --from 2027-01-01 --days 31 --per-day 2 --out content/enero.json
```

For each day: theme, emotion, template, voice or silence, and the length of the lines. It rotates what has been used least, never repeats a template two days running, proposes a voice for one film in three, and leans towards what works only when the evidence is moderate. It proposes; it does not write the stories.

## Originality

Before filming, each line is compared with every line of every earlier film and with the rest of the batch. A near copy is rejected; an echo is a warning. An `id` that was published cannot be used again with other words.
