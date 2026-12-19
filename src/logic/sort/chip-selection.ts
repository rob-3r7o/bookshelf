// Port of the year and tag chip selection logic in lib/ui/home_screen/widgets/sort_bottom_sheet.dart:150-334
// (`_onYearChipPressed`, `_onTagChipPressed`, `_buildYearChips`, `_buildTagChips`),
// as pure functions. The widgets only render what these return.
//
// Deviations (documented): "select all" is highlighted by SET equality, not by Dart's string
// equality (`selectedYears == dbYears.join('|||||')`), which breaks when the same selection is
// stored in another order; nothing here mutates its input lists (Dart sorts and extends the
// shared `dbTags` list); an empty library list makes select-all a no-op instead of storing ''.
import { removeDiacritics } from '../../core/helpers/helpers';
import { SELECTION_SEPARATOR } from './sort-state';

export interface Chip {
  /** The year as text, or the tag. */
  value: string;
  selected: boolean;
  /**
   * False for a selected value that no longer exists in the library. Dart still shows it, as
   * a selected chip, so the user can remove it (`:222-226,287-291`).
   */
  inLibrary: boolean;
}

export interface ChipStrip {
  /** Selected chips first, then the others; select-all/none chip excluded. */
  chips: Chip[];
  /** Whether the select-all chip is highlighted. */
  allSelected: boolean;
  /** New stored value when the select-all chip is pressed (null = clear the filter). */
  toggleAllResult: string | null;
}

/** Selected values from the stored string (`split('|||||')`, a leading '' dropped as Dart does). */
export function parseSelection(stored: string | null): string[] {
  if (stored === null) return [];
  const parts = stored.split(SELECTION_SEPARATOR);
  if (parts[0] === '') parts.shift();
  return parts;
}

/**
 * `_onYearChipPressed` / `_onTagChipPressed`: add `value` to (selected) or remove every copy of it
 * from (not selected) the stored selection; an empty selection is stored as null. Click order is
 * kept, as in Dart. A value already selected is not added twice.
 */
export function toggleChip(stored: string | null, value: string, selected: boolean): string | null {
  const list = parseSelection(stored);
  const next = selected
    ? list.includes(value)
      ? list
      : [...list, value]
    : list.filter((v) => v !== value);
  return next.length === 0 ? null : next.join(SELECTION_SEPARATOR);
}

/**
 * `_buildYearChips`. `libraryYears` is the finish-year list of the READ list (in the order the
 * caller keeps it; duplicates are removed). Selected years that are not in the library are
 * appended after the library years (still selectable). A selected entry that is not an integer
 * is ignored (Dart's `int.parse` would throw).
 */
export function buildYearChips(libraryYears: readonly number[], stored: string | null): ChipStrip {
  const library = unique(libraryYears.map(String));
  const selected = parseSelection(stored).filter((s) => /^-?\d+$/.test(s));
  const librarySet = new Set(library);
  const all = [...library, ...unique(selected.filter((s) => !librarySet.has(s)))];
  const selectedSet = new Set(selected);

  return {
    chips: selectedFirst(all, selectedSet, librarySet),
    // Dart compares with the library list only, so a selected extra year turns it off.
    allSelected: library.length > 0 && sameSet(selectedSet, librarySet),
    toggleAllResult:
      library.length === 0 || sameSet(selectedSet, librarySet)
        ? null
        : library.join(SELECTION_SEPARATOR),
  };
}

/**
 * `_buildTagChips`. `libraryTags` = tags of ALL non-deleted books. Selected tags missing from
 * the library are added; every chip is ordered by `removeDiacritics(lower)` code units (selected
 * first, then the rest). As in Dart, the select-all value is the whole displayed list (library
 * plus selected extras) in that order, so a selected extra tag does not switch select-all off.
 */
export function buildTagChips(libraryTags: readonly string[], stored: string | null): ChipStrip {
  const librarySet = new Set(libraryTags);
  const selected = parseSelection(stored);
  const selectedSet = new Set(selected);
  const displayed = sortByKey(unique([...libraryTags, ...selected]));
  const displayedSet = new Set(displayed);

  const allSelected = displayed.length > 0 && sameSet(selectedSet, displayedSet);
  return {
    chips: selectedFirst(displayed, selectedSet, librarySet),
    allSelected,
    toggleAllResult:
      displayed.length === 0 || allSelected ? null : displayed.join(SELECTION_SEPARATOR),
  };
}

function selectedFirst(
  values: readonly string[],
  selected: ReadonlySet<string>,
  library: ReadonlySet<string>,
): Chip[] {
  const chip = (value: string): Chip => ({
    value,
    selected: selected.has(value),
    inLibrary: library.has(value),
  });
  return [...values.filter((v) => selected.has(v)), ...values.filter((v) => !selected.has(v))].map(
    chip,
  );
}

/** Code-unit order of `removeDiacritics(x.toLowerCase())`, key computed once, stable. */
function sortByKey(values: string[]): string[] {
  return values
    .map((value) => ({ value, key: removeDiacritics(value.toLowerCase()) }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map((e) => e.value);
}

const unique = (values: readonly string[]): string[] => [...new Set(values)];

function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return a.size === b.size && [...a].every((v) => b.has(v));
}
