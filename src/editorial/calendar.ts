import { hashString, rng } from '../core/math.ts';
import { THEMES, type EmotionId, type StyleId, type TemplateId, type ThemeId } from '../core/schema.ts';
import { TEMPLATE_META, THEME_PLAN } from '../core/templates.ts';
import { usedTemplates, type Ledger } from './ledger.ts';
import type { Advice } from './recommend.ts';

export type Slot = { date: string; theme: ThemeId; emotion: EmotionId; template: TemplateId; style: StyleId; needsImage: boolean; narrated: boolean; limits: { hook: number; body: number; close: number; beats: number }; why: string };

const addDays = (d: string, n: number): string => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/**
 * Proposes what to write for each day: themes in turn, never the same template twice in a row, one
 * voice in three. Results only tip the balance when recommend() found moderate evidence.
 */
export const planCalendar = (l: Ledger, o: { from: string; days: number; perDay: number; images: boolean; advice?: Advice }): Slot[] => {
  const r = rng(hashString(`${o.from}:${o.days}:${l.films.length}`));
  const used: TemplateId[] = usedTemplates(l);
  const ready = l.films.filter((f) => f.status === 'ready');
  const themes: ThemeId[] = ready.map((f) => f.theme);
  const spoken = ready.map((f) => f.narrated);
  const liked = new Set((o.advice?.findings ?? []).filter((f) => f.evidence === 'moderate' && f.median > f.others).map((f) => `${f.dimension}:${f.value}`));
  const age = (list: readonly string[], x: string) => {
    const at = list.lastIndexOf(x);
    return at < 0 ? 60 : Math.min(60, list.length - at);
  };
  const out: Slot[] = [];
  for (let d = 0; d < o.days; d++) for (let k = 0; k < o.perDay; k++) {
    const theme = [...THEMES].map((t) => ({ t, s: age(themes, t) * (liked.has(`theme:${t}`) ? 1.6 : 1) + r() * 4 })).sort((a, b) => b.s - a.s)[0]!.t;
    const pool = THEME_PLAN[theme].templates.filter((t) => o.images || TEMPLATE_META[t].images !== 'required');
    // most people meet a reel without sound: a voice only after two films without one
    const quiet = !spoken.slice(-2).includes(true);
    const template = [...pool].map((t) => ({ t, s: age(used, t) * (liked.has(`template:${t}`) ? 1.6 : 1) + (quiet && TEMPLATE_META[t].narrated ? 8 : 0) + r() * 4 })).sort((a, b) => b.s - a.s)[0]!.t;
    const m = TEMPLATE_META[template];
    const narrated = quiet && m.narrated;
    themes.push(theme);
    used.push(template);
    spoken.push(narrated);
    out.push({
      date: addDays(o.from, d), theme, emotion: m.emotions[Math.floor(r() * m.emotions.length)]!, template, style: m.styles[0]!, needsImage: m.images === 'required', narrated, limits: m.limits,
      why: liked.has(`theme:${theme}`) || liked.has(`template:${template}`) ? 'has worked well before (moderate evidence)' : 'rests what was used recently',
    });
  }
  return out;
};
