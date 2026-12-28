import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Check } from '../qa/types.ts';

const FONTS = 24;

/** The typefaces travel with the project. Without one of them the browser would use its own and say nothing. */
export const checkFonts = (root: string): Check => {
  const dir = path.join(root, 'assets/fonts');
  const files = existsSync(dir) ? readdirSync(dir).filter((x) => x.endsWith('.woff2')) : [];
  const bad = files.filter((x) => readFileSync(path.join(dir, x)).subarray(0, 4).toString('latin1') !== 'wOF2');
  const ok = files.length >= FONTS && !bad.length;
  return {
    id: 'fonts',
    level: ok ? 'pass' : 'fail',
    message: bad.length ? `damaged: ${bad.join(', ')}` : ok ? `the ${files.length} font files are in place` : `only ${files.length} of ${FONTS} font files`,
    ...(ok ? {} : { hint: 'restore assets/fonts from the repository' }),
  };
};
