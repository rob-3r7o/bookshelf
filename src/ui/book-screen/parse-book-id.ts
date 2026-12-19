// The id in `/book/:id`.
const BOOK_ID = /^[1-9]\d*$/;

/** The id of `/book/:id`; null for anything that cannot be a stored id (`abc`, `0`, `1.5`, `-1`). */
export function parseBookId(param: string | undefined): number | null {
  if (param === undefined || !BOOK_ID.test(param)) return null;
  const id = Number(param);
  return Number.isSafeInteger(id) ? id : null;
}
