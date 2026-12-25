// The two cards of a suggestion: the small one of a row, and the large one with the reason and with
// what can be done about the book. Plain elements, dressed by the list around them (cards-sx.ts).
// No Dart counterpart.
import { memo, useId } from 'react';
import { Link } from 'react-router';
import { td } from '../../core/i18n/discover';
import type { DiscoverBook, ShelfId } from '../../logic/discover/contract';
import type { Book } from '../../model/book';
import { paths } from '../app-shell/routes';
import { isolate } from '../common/rtl';
import { CoverPicture } from './cover-picture';
import { LaterControl } from './later-control';
import { ReasonLine } from './reason-line';
import { factsOf, isRising, lineOf, seriesPlace } from './suggestion-text';
import type { SuggestionActions } from './use-suggestion-actions';

/** Where a card leads: a book of the reader's own to its page in the library. */
const target = (shelf: ShelfId | 'similar', { key, own }: DiscoverBook): string =>
  shelf === 'later' && own !== null ? paths.book(own.id) : paths.discoverBook(key);

interface CardProps {
  book: DiscoverBook;
  shelf: ShelfId | 'similar';
  /** The library's own, if it has the book. */
  copy: Book | undefined;
  actions: SuggestionActions;
  language: string;
  /** 0 for the card that the Tab key goes to, and its buttons; -1 for the others. */
  tabIndex?: 0 | -1;
}

function CardLink({
  book,
  shelf,
  tabIndex,
  describedBy,
}: Pick<CardProps, 'book' | 'shelf' | 'tabIndex'> & { describedBy?: string | undefined }) {
  return (
    <Link
      className="card-link"
      to={target(shelf, book)}
      tabIndex={tabIndex}
      dir="auto"
      aria-describedby={describedBy}
    >
      {book.title}
    </Link>
  );
}

export const SmallCard = memo(function SmallCard({
  book,
  shelf,
  copy,
  actions,
  language,
  tabIndex,
}: CardProps) {
  const line = lineOf(shelf, book, language);
  return (
    <li className="card small" data-book={book.key} data-testid="suggestion">
      <div className="cover">
        <CoverPicture title={book.title} author={book.author} cover={book.cover} copy={copy} />
      </div>
      <CardLink book={book} shelf={shelf} tabIndex={tabIndex} />
      <span className="author" dir="auto">
        {book.author}
      </span>
      {line === '' ? null : (
        <span className={isRising(shelf, book) ? 'line rising' : 'line'}>{line}</span>
      )}
      {shelf === 'later' ? null : (
        <LaterControl book={book} copy={copy} actions={actions} tabIndex={tabIndex} />
      )}
    </li>
  );
});

export const LargeCard = memo(function LargeCard({
  book,
  shelf,
  copy,
  because,
  actions,
  language,
  tabIndex,
  onDismiss,
  place = null,
  hasReason = true,
}: CardProps & {
  /** The library's copy of the book that the reason names. */
  because?: Book | undefined;
  /** "Not interested", pressed on this button. */
  onDismiss: (book: DiscoverBook, button: HTMLElement) => void;
  /** The place in the chart, above the title. */
  place?: string | null;
  /** Without it the card does not say why the book is there. */
  hasReason?: boolean;
}) {
  const facts = factsOf(book, language);
  const reason = hasReason ? book.reason : null;
  // Whoever comes to the title with the Tab key hears why the book is there.
  const reasonId = useId();
  // The reason says so already.
  const series = reason?.kind === 'series' ? null : book.series;
  return (
    <li className="card wide" data-book={book.key} data-testid="suggestion">
      <div className={reason === null ? 'large bare' : 'large'}>
        {reason === null ? null : <ReasonLine id={reasonId} reason={reason} because={because} />}
        <div className="cover">
          <CoverPicture title={book.title} author={book.author} cover={book.cover} copy={copy} />
        </div>
        <div className="about">
          {place === null ? null : <span className="place">{place}</span>}
          <CardLink
            book={book}
            shelf={shelf}
            tabIndex={tabIndex}
            describedBy={reason === null ? undefined : reasonId}
          />
          <span className="author" dir="auto">
            {book.author}
          </span>
          {series === null ? null : (
            <span className="line" dir="auto">
              {seriesPlace(series)}
            </span>
          )}
          {facts.length === 0 ? null : <span className="line">{facts.join(' · ')}</span>}
        </div>
        {shelf === 'later' ? null : (
          <div className="actions">
            <LaterControl book={book} copy={copy} actions={actions} wide tabIndex={tabIndex} />
            {copy !== undefined ? null : (
              <button
                type="button"
                className="dismiss"
                aria-label={td('bookshelf_discover_not_interested_of', [isolate(book.title)])}
                tabIndex={tabIndex}
                onClick={(event) => onDismiss(book, event.currentTarget)}
              >
                {td('bookshelf_discover_not_interested')}
              </button>
            )}
          </div>
        )}
      </div>
    </li>
  );
});
