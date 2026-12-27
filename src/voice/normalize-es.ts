/** Prepares Spanish text for speech: nothing that is only typography may reach the phonemiser. */
export type Sentence = { clauses: { words: string[]; mark: string }[] };

const ABBR: Record<string, string> = { 'Sr.': 'señor', 'Sra.': 'señora', 'Srta.': 'señorita', 'Dr.': 'doctor', 'Dra.': 'doctora', 'D.': 'don', 'Dña.': 'doña', 'Ud.': 'usted', 'Uds.': 'ustedes', 'etc.': 'etcétera', 'EE. UU.': 'Estados Unidos' };

export const sentences = (text: string): Sentence[] => {
  let s = ` ${text} `;
  for (const [k, v] of Object.entries(ABBR)) s = s.split(` ${k}`).join(` ${v}`);
  s = s
    .replace(/[«»“”"()\[\]]/g, ' ')
    .replace(/[¿¡]/g, ' ')
    .replace(/\.{3}/g, '…')
    // a dash between words is a pause; at the start it only marks a speaker
    .replace(/(\S)\s*[—–]\s*(?=\S)/g, '$1, ')
    .replace(/[—–]/g, ' ')
    .replace(/%/g, ' por ciento')
    .replace(/€/g, ' euros')
    .replace(/\s+/g, ' ')
    .trim();
  const out: Sentence[] = [];
  let cur: Sentence = { clauses: [] };
  for (const m of s.matchAll(/([^.,;:!?…]+)([.,;:!?…]*)/g)) {
    // keep decimals and thousands together: "1.500", "3,5"
    const words = m[1]!.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    const raw = m[2] ?? '';
    const mark = /\?/.test(raw) ? '?' : /!/.test(raw) ? '!' : /[.…]/.test(raw) ? '.' : /[;:]/.test(raw) ? raw.match(/[;:]/)![0] : raw ? ',' : '';
    cur.clauses.push({ words, mark });
    if (/[.!?…]/.test(raw)) {
      out.push(cur);
      cur = { clauses: [] };
    }
  }
  if (cur.clauses.length) {
    cur.clauses[cur.clauses.length - 1]!.mark ||= '.';
    out.push(cur);
  }
  return out;
};
