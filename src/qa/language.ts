import { plainText } from '../core/markup.ts';
import { strip } from '../core/schema.ts';
import type { Check } from './types.ts';

/*
 * What this page is not: a motivational account, a bait for comments, a source of quotations nobody said.
 * These rules catch the obvious cases. Taste is still the job of whoever writes.
 */

/** Sentences worn smooth by a million posters. */
const WORN = [
  'la vida es corta', 'la vida es un viaje', 'la vida es bella', 'la vida te da', 'nunca te rindas', 'no te rindas', 'persigue tus suenos', 'sigue tus suenos', 'cree en ti', 'si crees en ti', 'todo pasa por algo', 'el tiempo lo cura todo',
  'el tiempo pone todo en su lugar', 'sal de tu zona de confort', 'zona de confort', 'la mejor version de ti', 'tu mejor version', 'vive el momento', 'vive el presente', 'aprende a soltar', 'querer es poder', 'el cambio esta en ti', 'suelta lo que', 'rodeate de personas',
  'no dejes para manana', 'lo mejor esta por venir', 'eres mas fuerte de lo que', 'el exito es', 'la felicidad esta en', 'ama y seras amado', 'recuerda que', 'nunca es tarde para',
];
/** Asking for the reaction instead of deserving it. */
const BAIT = [
  /\b(comenta|comentad|comenten|escribe|dejame|deja) (abajo|en (los )?comentarios|un comentario|tu|«?si»?)/, /\b(etiqueta|menciona) a\b/, /\b(dale|dar|da) (un )?(like|me gusta)/, /\bcomparte (si|esto|este|con)/, /\b(sigueme|siguenos|siguame) (para|si)/,
  /\bguarda (este|esta|esto)( video| reel| publicacion| frase)?\b/, /\bte leo\b/, /\bdoble tap\b/, /\blink en (la )?bio\b/, /\bsi estas de acuerdo\b/, /\bescribe (si|amen)\b/,
];
/** People whose names appear under sentences they never wrote. */
const FAMOUS = [
  'borges', 'garcia marquez', 'gabriel garcia', 'cortazar', 'neruda', 'benedetti', 'galeano', 'octavio paz', 'rulfo', 'sabato', 'cervantes', 'quevedo', 'machado', 'lorca', 'unamuno', 'ortega y gasset', 'gala', 'saramago', 'pessoa', 'coelho', 'bukowski', 'hemingway',
  'einstein', 'nietzsche', 'freud', 'jung', 'schopenhauer', 'kafka', 'dostoievski', 'dostoyevski', 'tolstoi', 'camus', 'sartre', 'cioran', 'kierkegaard', 'platon', 'socrates', 'aristoteles', 'seneca', 'marco aurelio', 'epicteto', 'confucio', 'buda', 'shakespeare', 'oscar wilde', 'mark twain', 'frida kahlo',
  'gandhi', 'churchill', 'mandela', 'viktor frankl', 'cinzeaca',
];
const norm = (s: string): string => strip(plainText(s)).replace(/-/g, ' ').replace(/[^a-z0-9«» ]+/g, ' ').replace(/\s+/g, ' ').trim();

export const checkLanguage = (lines: readonly string[], description: string, work: string | undefined): Check[] => {
  const out: Check[] = [];
  const all = [...lines, ...description.split('\n')].filter(Boolean);
  const worn = all.map((l) => ({ l, w: WORN.find((w) => ` ${norm(l)} `.includes(` ${w} `)) })).find((x) => x.w);
  out.push(worn
    ? { id: 'cliche', level: 'fail', value: worn.l, message: `a line that everybody has already read: "${worn.w}"`, hint: 'say what happened to one person, with an object in it' }
    : { id: 'cliche', level: 'pass', message: 'none of the usual motivational formulas' });
  const bait = all.find((l) => BAIT.some((re) => re.test(norm(l))));
  out.push(bait
    ? { id: 'engagement-bait', level: 'fail', value: bait, message: 'the text asks for a reaction', hint: 'Meta lowers the reach of posts that beg for comments, likes or shares; remove the request' }
    : { id: 'engagement-bait', level: 'pass', message: 'nobody is asked to comment, tag or share' });
  // "...", — Someone; or a famous name anywhere near a quotation
  const quoted = all.find((l) => {
    const n = norm(l);
    const signed = /[»”".]\s*[—–-]\s*\p{Lu}\p{Ll}+(\s+\p{Lu}\p{Ll}+)+\s*$/u.test(l);
    const said = FAMOUS.some((f) => ` ${n} `.includes(` ${f} `)) && /(«|“|"|\bdijo\b|\bdecia\b|\bescribio\b|\bsegun\b|—\s*\p{Lu})/u.test(l);
    return signed || said;
  });
  if (quoted) out.push({ id: 'attribution', level: 'fail', value: quoted, message: 'a sentence is attributed to a real person', hint: 'publish only original text; never invent or repeat quotations' });
  else if (work) out.push({ id: 'attribution', level: 'warn', value: work, message: `the signature names a work: "${work}"`, hint: 'only correct if the text really is an excerpt chosen by the author. Text written for the reel must be signed with the name alone' });
  else out.push({ id: 'attribution', level: 'pass', message: 'no quotations and no borrowed names' });
  return out;
};
