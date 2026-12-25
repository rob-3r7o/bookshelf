// The cover of a suggestion: a loaded picture that is too narrow to be a cover gives way to the one
// that the app draws.
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BookStatus } from './helpers/books';
import { cardIn, FANTASY_READER, openDiscover, own } from './helpers/discover';

vi.mock('../../src/ui/books-screen/use-cover-url', () => ({
  useCoverUrl: (_: number, hasCover: boolean) => (hasCover ? 'blob:own' : null),
}));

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

it("shows the library's own cover, however small it is", async () => {
  const { stores } = await openDiscover('/discover', {
    books: [...FANTASY_READER, own(4, { status: BookStatus.forLater })],
  });
  await screen.findByTestId('shelf-later');
  const { books } = stores.library.getState();
  act(() =>
    stores.library.setState({
      books: books.map((b) => (b.title === 'Thornwood' ? b.copyWith({ hasCover: true }) : b)),
    }),
  );
  const picture = () => cardIn(screen.getByTestId('shelf-later'), 'Thornwood').querySelector('img');
  await waitFor(() => expect(picture()?.getAttribute('src')).toBe('blob:own'));
  Object.defineProperty(picture(), 'naturalWidth', { value: 50 });
  fireEvent.load(picture()!);
  expect(picture()?.dataset.shown).toBe('true');
});
