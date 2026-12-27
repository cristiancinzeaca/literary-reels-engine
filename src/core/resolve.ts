import { hashString, rng } from './math.ts';
import { TEMPLATE_META, THEME_PLAN } from './templates.ts';
import type { AmbienceId, Brand, MoodId, Reel, Signature, TemplateId } from './schema.ts';
import { TEMPLATES } from './schema.ts';

/** A reel with every default decided. This is what the film and the sound departments receive. */
export type ResolvedReel = Omit<Reel, 'template' | 'signature' | 'music'> & {
  template: TemplateId;
  seed: number;
  narrator: string | null;
  /** The narrator also reads what is written. Otherwise a voice is only heard in lines without text. */
  reads: boolean;
  signature: Signature | false;
  music: false | { mood: MoodId; file?: string; from?: number; gainDb: number };
  ambience?: false | AmbienceId;
  textScale: number;
  /** Raised by the automatic correction when a line does not stand out enough. 0 = as designed. */
  boost: number;
};

/** Picks a set that suits theme and style, can be made with what the story brings, and was not used recently. */
export const chooseTemplate = (reel: Reel, used: readonly TemplateId[], seed: number): TemplateId => {
  const beats = [reel.hook, ...reel.body, reel.close];
  const pictures = beats.some((b) => b.image);
  const able = (t: TemplateId) => (TEMPLATE_META[t].images === 'required' ? pictures : true);
  const byTheme = THEME_PLAN[reel.theme].templates.filter(able);
  const byStyle = reel.style ? TEMPLATES.filter((t) => able(t) && TEMPLATE_META[t].styles.includes(reel.style!)) : [];
  const both = byStyle.filter((t) => byTheme.includes(t));
  // a story with pictures wants a set that shows them
  const withPictures = pictures ? [...both, ...byStyle, ...TEMPLATES.filter((t) => TEMPLATE_META[t].images === 'required')].filter((t) => TEMPLATE_META[t].images) : [];
  const pool = [...new Set(withPictures.length ? withPictures : both.length ? both : byStyle.length ? byStyle : byTheme)];
  const age = (t: TemplateId) => {
    const at = used.lastIndexOf(t);
    return at < 0 ? Infinity : used.length - at;
  };
  const oldest = Math.max(...pool.map(age));
  const fresh = pool.filter((t) => age(t) === oldest);
  return fresh[Math.floor(rng(seed + 77)() * fresh.length)]!;
};

/** Fills in template, mood, narrator, signature and seed. `used` lists recent templates, oldest first. */
export const resolveReel = (reel: Reel, brand: Brand, used: readonly TemplateId[] = []): ResolvedReel => {
  const seed = reel.seed ?? hashString(reel.id) % 100000;
  const plan = THEME_PLAN[reel.theme];
  const r = rng(seed + 78);
  const template = reel.template ?? chooseTemplate(reel, used, seed);
  const meta = TEMPLATE_META[template];
  const beats = [reel.hook, ...reel.body, reel.close];
  const wantsVoice = reel.voice ?? (meta.narrated || beats.some((b) => !b.text && b.say));
  const narrator = wantsVoice === false ? null : typeof wantsVoice === 'string' ? wantsVoice : brand.narrator;
  const sig = reel.signature === false || brand.signature === false
    ? (reel.signature && typeof reel.signature === 'object' ? reel.signature : false)
    : { ...brand.signature, ...(reel.signature ?? {}) };
  const signature = sig === false ? false : { ...sig, name: sig.name ?? brand.author };
  const music = reel.music === false
    ? (false as const)
    : { ...(reel.music ?? {}), mood: reel.music?.mood ?? plan.moods[Math.floor(r() * plan.moods.length)]!, gainDb: reel.music?.gainDb ?? 0 };
  return {
    ...reel,
    template,
    seed,
    narrator,
    reads: narrator !== null && (reel.voice !== undefined || meta.narrated),
    signature: signature && !signature.name && !signature.image ? false : signature,
    music,
    loop: reel.loop ?? meta.loop,
    textScale: brand.textScale,
    boost: 0,
  };
};
