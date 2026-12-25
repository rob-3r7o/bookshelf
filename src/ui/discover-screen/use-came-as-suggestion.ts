// Whether a book may be looked up at Open Library and Apple. A book of the library never is: nobody
// there is to learn what is in it. One that was a suggestion when it came onto the page was looked
// up already, and keeps what it shows when it is saved for later. No Dart counterpart.
import { useState } from 'react';
import type { Book } from '../../model/book';

/** `name` tells the books apart that the same part of the page shows one after the other. */
export function useCameAsSuggestion(name: string, copy: Book | undefined): boolean {
  const isSuggestion = copy === undefined;
  const [first, setFirst] = useState({ name, isSuggestion });
  if (first.name === name) return first.isSuggestion || isSuggestion;
  setFirst({ name, isSuggestion });
  return isSuggestion;
}
