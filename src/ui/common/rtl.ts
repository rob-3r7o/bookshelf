// What the style plugin (../direction.ts) cannot mirror in a right-to-left language: the icons that
// point somewhere and the left and right arrow keys.
import type { KeyboardEvent } from 'react';

/** `sx` of an icon that means a direction (back, open elsewhere). */
export const mirrorInRtl = { '[dir="rtl"] &': { transform: 'scaleX(-1)' } } as const;

/**
 * 1 for the arrow that points forward along a row as it is drawn (right; left in a right-to-left
 * page), -1 for the one that points back, 0 for any other key.
 */
export function arrowStep(event: KeyboardEvent): -1 | 0 | 1 {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return 0;
  const rtl = event.currentTarget.closest('[dir]')?.getAttribute('dir') === 'rtl';
  return (event.key === 'ArrowRight') !== rtl ? 1 : -1;
}

/**
 * A title or a tag inside a sentence of the app's: it keeps its own direction, so that its marks
 * stay at its ends.
 */
export function isolate(text: string): string {
  const needed = document.documentElement.dir === 'rtl' || /[\u0590-\u08FF]/.test(text);
  return needed ? `\u2068${text}\u2069` : text;
}
