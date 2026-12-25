// "Because you liked Dune", with that book's own cover before it. No Dart counterpart.
import type { Reason } from '../../logic/discover/contract';
import type { Book } from '../../model/book';
import { BookCover } from '../books-screen/book-cover';
import { reasonOf } from './suggestion-text';

export function ReasonLine({
  id,
  reason,
  because,
}: {
  id?: string;
  reason: Reason;
  /** The library's copy of the book that the reason names. */
  because?: Book | undefined;
}) {
  const { text, about } = reasonOf(reason);
  const [before, after = ''] = text.split('{}');
  return (
    <div id={id} className="reason" data-testid="reason">
      {because?.hasCover === true ? (
        <BookCover id={because.id!} hasCover width="1.5rem" height="2.25rem" radius={3} />
      ) : null}
      <span>
        {before}
        {about === null ? null : (
          <b>
            <bdi>{about}</bdi>
          </b>
        )}
        {after}
      </span>
    </div>
  );
}
