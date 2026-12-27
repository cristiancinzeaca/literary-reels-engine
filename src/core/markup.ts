/**
 * Inline markup for on-screen text. Deliberately tiny, so that an agent can write it safely:
 *   *cursiva*      italic
 *   ~~tachado~~    struck out (the typewriter really types it and then crosses it out)
 *   |              forced line break
 */
export type Char = { c: string; italic: boolean; strike: boolean };
export type Run = { text: string; italic: boolean; strike: boolean };
export type Word = { runs: Run[]; text: string; strike: boolean; breakBefore: boolean };

export const parseChars = (src: string): Char[] => {
  const out: Char[] = [];
  let italic = false;
  let strike = false;
  for (let i = 0; i < src.length; i++) {
    if (src[i] === '~' && src[i + 1] === '~') {
      strike = !strike;
      i++;
    } else if (src[i] === '*') {
      italic = !italic;
    } else {
      out.push({ c: src[i]!, italic, strike });
    }
  }
  return out;
};

export const parseWords = (src: string): Word[] => {
  const words: Word[] = [];
  let runs: Run[] = [];
  let breakNext = false;
  const flush = () => {
    if (runs.length === 0) return;
    words.push({
      runs,
      text: runs.map((r) => r.text).join(''),
      strike: runs.every((r) => r.strike),
      breakBefore: breakNext,
    });
    runs = [];
    breakNext = false;
  };
  for (const ch of parseChars(src)) {
    if (ch.c === '|') {
      flush();
      breakNext = true;
    } else if (/\s/.test(ch.c)) {
      flush();
    } else {
      const last = runs[runs.length - 1];
      if (last && last.italic === ch.italic && last.strike === ch.strike) last.text += ch.c;
      else runs.push({ text: ch.c, italic: ch.italic, strike: ch.strike });
    }
  }
  flush();
  return words;
};

/** Text as seen (struck words included). */
export const plainText = (src: string): string =>
  parseWords(src)
    .map((w) => w.text)
    .join(' ');

/** Text as it should be read aloud: struck words and dialogue dashes are not spoken. */
export const spokenText = (src: string): string =>
  parseChars(src)
    .filter((c) => !c.strike)
    .map((c) => (c.c === '|' ? ' ' : c.c))
    .join('')
    .replace(/\s+([.,;:!?…])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
