// "For later" on a suggestion: a button until the library has the book, then a mark that leads to it.
// No Dart counterpart.
import BookmarkAddOutlinedIcon from '@mui/icons-material/BookmarkAddOutlined';
import BookmarkAddedIcon from '@mui/icons-material/BookmarkAdded';
import { useLayoutEffect, useRef, useState, type Ref } from 'react';
import { Link } from 'react-router';
import { td } from '../../core/i18n/discover';
import { t } from '../../core/i18n/en';
import type { DiscoverBook } from '../../logic/discover/contract';
import type { Book } from '../../model/book';
import { paths } from '../app-shell/routes';
import { isolate } from '../common/rtl';
import { cardLink, cardOf, focusAfterUndo } from './card-focus';
import type { SuggestionActions } from './use-suggestion-actions';

export function LaterControl({
  book,
  copy,
  actions,
  description,
  wide = false,
  tabIndex,
}: {
  book: DiscoverBook;
  copy: Book | undefined;
  actions: SuggestionActions;
  /** Goes into the library with the book. */
  description?: string | null;
  /** With its words, not only the picture. */
  wide?: boolean;
  tabIndex?: 0 | -1;
}) {
  const [busy, setBusy] = useState(false);
  const control = useRef<HTMLElement>(null);
  // The button is gone once the book is there: whoever has just used it stays where it was.
  const follow = useRef(false);
  const has = copy !== undefined;
  useLayoutEffect(() => {
    if (!has) return;
    if (follow.current && document.activeElement === document.body) control.current?.focus();
    follow.current = false;
  }, [has]);

  const className = `later${wide ? ' wide-button' : ''}`;
  if (copy !== undefined) {
    const label = td('bookshelf_discover_in_library_of', [isolate(book.title)]);
    return (
      <Link
        ref={control as Ref<HTMLAnchorElement>}
        to={paths.book(copy.id!)}
        className={`${className} has`}
        aria-label={label}
        title={wide ? undefined : label}
        tabIndex={tabIndex}
      >
        <BookmarkAddedIcon fontSize="inherit" />
        {wide ? <span>{td('bookshelf_discover_in_library')}</span> : null}
      </Link>
    );
  }
  const label = td('bookshelf_discover_later_of', [isolate(book.title)]);
  return (
    <button
      ref={control as Ref<HTMLButtonElement>}
      type="button"
      className={className}
      aria-label={label}
      title={wide ? undefined : label}
      aria-busy={busy || undefined}
      tabIndex={tabIndex}
      onClick={(event) => {
        if (busy) return;
        const list = cardOf(event.currentTarget)?.parentElement;
        follow.current = document.activeElement === event.currentTarget;
        setBusy(true);
        void actions
          .add(book, { description, onUndo: () => focusAfterUndo(() => cardLink(book.key, list)) })
          .finally(() => setBusy(false));
      }}
    >
      <BookmarkAddOutlinedIcon fontSize="inherit" />
      {wide ? <span>{t('book_status_for_later')}</span> : null}
    </button>
  );
}
