import { staticFile } from 'remotion';

/** Typefaces travel with the project (OFL / Apache 2.0), so rendering never touches the network. */
const FACES = {
  // Revival of the types Joaquín Ibarra used in Madrid for the Royal Academy's Quijote of 1780.
  ibarra: ['Ibarra Real Nova', 'ibarra-real-nova', ['400-normal', '500-normal', '600-normal', '700-normal', '400-italic', '500-italic', '600-italic']],
  fell: ['IM Fell DW Pica', 'im-fell-dw-pica', ['400-normal', '400-italic']],
  elite: ['Special Elite', 'special-elite', ['400-normal']],
  standard: ['Old Standard TT', 'old-standard-tt', ['400-normal', '400-italic', '700-normal']],
  abril: ['Abril Fatface', 'abril-fatface', ['400-normal']],
  cormorant: ['Cormorant', 'cormorant', ['500-normal', '600-normal', '700-normal', '500-italic', '600-italic']],
  inter: ['Inter', 'inter', ['400-normal', '500-normal', '600-normal']],
  plex: ['IBM Plex Mono', 'ibm-plex-mono', ['500-normal', '600-normal']],
} as const;

export type FontKey = keyof typeof FACES;
export const FAMILY = Object.fromEntries(Object.entries(FACES).map(([k, v]) => [k, v[0]])) as Record<FontKey, string>;

const loaded = new Map<string, Promise<void>>();

export const loadFonts = async (keys: readonly FontKey[]): Promise<void> => {
  await Promise.all(
    keys.flatMap((k) => {
      const [family, slug, files] = FACES[k];
      return files.map((f) => {
        const id = `${slug}-${f}`;
        if (!loaded.has(id)) {
          const [weight, style] = f.split('-') as [string, string];
          const face = new FontFace(family, `url(${staticFile(`fonts/${id}.woff2`)}) format('woff2')`, { weight, style });
          loaded.set(id, face.load().then((x) => void document.fonts.add(x)));
        }
        return loaded.get(id)!;
      });
    }),
  );
};
