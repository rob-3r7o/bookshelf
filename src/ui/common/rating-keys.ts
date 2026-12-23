// Web-only: keyboard fix for MUI Rating in WebKit (Safari).
// With no rating, Tab lands on MUI's hidden "no rating" radio, which sits after the last star.
// Chromium and Firefox wrap ArrowRight/ArrowDown from it to the first star; WebKit does not
// wrap radio groups, so the key did nothing there. This handler moves to the first star in
// every browser.
import type { KeyboardEvent } from 'react';
import { arrowStep } from './rtl';

/** `onKeyDown` for a Rating whose first step is `first` stars; `select(first)` sets the value. */
export function ratingKeyDown(first: number, select: (stars: number) => void) {
  return (event: KeyboardEvent<HTMLElement>) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || target.type !== 'radio' || target.value !== '') {
      return;
    }
    if (event.key !== 'ArrowDown' && arrowStep(event) !== 1) return;
    const firstInput = event.currentTarget.querySelector<HTMLInputElement>(
      `input[type="radio"][value="${first}"]`,
    );
    if (!firstInput) return;
    event.preventDefault();
    firstInput.focus();
    select(first);
  };
}
