// What the reader does with a book's other versions (model/other-version.ts), loaded with the part of
// the book page that shows them. No Dart counterpart.
import { showVersion, withoutVersion } from '../../core/helpers/merge/merge-book';
import { DartDateTime } from '../../model/dart-date-time';
import type { OtherVersion } from '../../model/other-version';
import type { Repository } from '../../resources/repository';
import { applyToCurrent, type Clock } from './book-actions';

/** The book shows this version; what it showed becomes the other one. */
export const chooseVersion = (repo: Repository, id: number, version: OtherVersion, clock: Clock) =>
  applyToCurrent(repo, id, (b) => showVersion(b, version, DartDateTime.now(clock)));

export const removeVersion = (repo: Repository, id: number, version: OtherVersion) =>
  applyToCurrent(repo, id, (b) => withoutVersion(b, version));

/** Undoes `removeVersion`, at the place it had. */
export const restoreVersion = (
  repo: Repository,
  id: number,
  version: OtherVersion,
  index: number,
) =>
  applyToCurrent(repo, id, (b) => {
    const others = withoutVersion(b, version).versions;
    return b.copyWith({ versions: [...others.slice(0, index), version, ...others.slice(index)] });
  });
