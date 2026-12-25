// The cover of a suggestion: a loaded picture that is too narrow to be a cover gives way to the one
// that the app draws.
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cardIn, openDiscover } from './helpers/discover';

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it.each([
  ['a cover', 180, 'true'],
  ['the narrowest real one', 73, 'true'],
  ['"No image available"', 60, undefined],
  ['the pixel for a cover that is not there', 1, undefined],
])('shows the picture only if it is a cover: %s', async (_, width, shown) => {
  await openDiscover('/discover');
  const card = cardIn(await screen.findByTestId('shelf-foryou'), 'Thornwood');
  const img = card.querySelector('img')!;
  expect(img.dataset.shown).toBe('false');
  Object.defineProperty(img, 'naturalWidth', { value: width });
  fireEvent.load(img);
  expect(card.querySelector('img')?.dataset.shown).toBe(shown);
});
