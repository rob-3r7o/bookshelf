// Validation for the bulk text edits. Dart (multi_select_fab.dart:189-219) wrote an empty author
// to every selected book, and its publisher sheet did nothing outside Android and iOS
// (plans/phase-2.md decision 5, inventory §7.1 items 1 and 2): here an empty (or blank) value is
// refused with a message and nothing is written; the text is stored trimmed.
export type BulkTextKind = 'author' | 'publisher' | 'series';

/** The value to store, or null when the text is empty (after trimming). */
export function normalizeBulkText(text: string): string | null {
  const value = text.trim();
  return value === '' ? null : value;
}
