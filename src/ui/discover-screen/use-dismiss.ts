// "Not interested" on a card: it goes at once, and the focus to the book beside it.
// No Dart counterpart.
import { useCallback } from 'react';
import { flushSync } from 'react-dom';
import type { DiscoverBook } from '../../logic/discover/contract';
import { cardLink, cardOf, focusAfterUndo, neighbourOf } from './card-focus';
import type { SuggestionActions } from './use-suggestion-actions';

export type Dismiss = (book: DiscoverBook, button: HTMLElement) => void;

export function useDismiss(actions: SuggestionActions): Dismiss {
  return useCallback(
    (book, button) => {
      const card = cardOf(button);
      const list = card?.parentElement;
      const neighbour = neighbourOf(card);
      flushSync(() => actions.hide(book, () => focusAfterUndo(() => cardLink(book.key, list))));
      neighbour?.focus({ preventScroll: true });
    },
    [actions],
  );
}
