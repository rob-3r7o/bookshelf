// The keyboard focus among the cards of a list. No Dart counterpart.
import { useCallback, useState, type FocusEvent, type KeyboardEvent } from 'react';
import type { DiscoverBook } from '../../logic/discover/contract';
import type { Visit } from './visits';

export const cardOf = (target: EventTarget | null): HTMLElement | null =>
  target instanceof Element ? target.closest<HTMLElement>('[data-book]') : null;

const linkOf = (card: Element | null | undefined): HTMLElement | null =>
  card?.querySelector<HTMLElement>('.card-link') ?? null;

/** The link of a book's card on the page; of several, that in `list`. */
export function cardLink(key: string, list?: Element | null): HTMLElement | null {
  const card = `[data-book="${CSS.escape(key)}"]`;
  return linkOf(list?.querySelector(card) ?? document.querySelector(card));
}

/** Who has pressed a button on `card`, which then goes away, is at the next book, else the last. */
export const neighbourOf = (card: HTMLElement | null): HTMLElement | null =>
  linkOf(card?.nextElementSibling ?? card?.previousElementSibling);

/** The title of the page, when `target` is not there. */
export function focusOrTitle(target: HTMLElement | null | undefined): void {
  const title = document.querySelector<HTMLElement>('main h1');
  if (title !== null) title.tabIndex = -1; // a heading only takes the focus when it may
  (target ?? title)?.focus({ preventScroll: true });
}

/**
 * After Undo, whose button goes away with its message: back to the book it was about. Not when the
 * focus is already somewhere else.
 */
export function focusAfterUndo(target: () => HTMLElement | null): void {
  const at = document.activeElement;
  if (at === null || at === document.body || at.closest('.MuiSnackbar-root') !== null)
    target()?.focus();
}

/**
 * A list of cards is one stop of the Tab key: `current` is the book it goes to, with its buttons.
 * `step` says how far one of the arrow keys goes, or null for any other key.
 */
export function useBookStops(
  visit: Visit,
  /** Of the list in the visit. */
  name: string,
  books: readonly DiscoverBook[],
  step: (event: KeyboardEvent<HTMLElement>, cards: readonly HTMLElement[]) => number | null,
) {
  const [stop, setStop] = useState(() => visit.stop(name));
  const onFocus = useCallback(
    (event: FocusEvent<HTMLElement>) => {
      const card = cardOf(event.target);
      if (card === null) return;
      const key = card.dataset.book!;
      setStop(key);
      visit.keepStop(name, key);
      // Wholly in sight. Not under a mouse button that has just gone down: the book would move
      // away from it.
      if (event.target.matches(':focus-visible'))
        card.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    },
    [visit, name],
  );
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const card = cardOf(event.target);
    if (card === null) return;
    const cards = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-book]')];
    const at = cards.indexOf(card);
    let by: number | null;
    if (event.key === 'Home') by = -at;
    else if (event.key === 'End') by = cards.length - 1 - at;
    else by = step(event, cards);
    if (by === null) return;
    event.preventDefault();
    linkOf(cards[Math.max(0, Math.min(cards.length - 1, at + by))])?.focus({ preventScroll: true });
  };
  const current = books.some(({ key }) => key === stop) ? stop : (books[0]?.key ?? null);
  return { current, onFocus, onKeyDown };
}
