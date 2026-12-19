// Year/tag chip selection (sort_bottom_sheet.dart:150-334).
import { describe, expect, it } from 'vitest';
import {
  buildTagChips,
  buildYearChips,
  parseSelection,
  toggleChip,
} from '../../../src/logic/sort/chip-selection';

const S = '|||||';
const values = (chips: { value: string }[]) => chips.map((c) => c.value);

describe('parseSelection', () => {
  it('splits on the separator and drops a leading empty element', () => {
    expect(parseSelection(null)).toEqual([]);
    expect(parseSelection(`a${S}b`)).toEqual(['a', 'b']);
    expect(parseSelection(`${S}a`)).toEqual(['a']);
    expect(parseSelection('')).toEqual([]);
  });
});

describe('toggleChip (_onYearChipPressed / _onTagChipPressed)', () => {
  it('appends in click order and stores null when empty', () => {
    let s: string | null = null;
    s = toggleChip(s, '2024', true);
    expect(s).toBe('2024');
    s = toggleChip(s, '2021', true);
    expect(s).toBe(`2024${S}2021`);
    s = toggleChip(s, '2024', false);
    expect(s).toBe('2021');
    s = toggleChip(s, '2021', false);
    expect(s).toBeNull();
  });

  it('removes every copy and does not add duplicates; unselecting an absent value is a no-op', () => {
    expect(toggleChip(`a${S}b${S}a`, 'a', false)).toBe('b');
    expect(toggleChip('a', 'a', true)).toBe('a');
    expect(toggleChip('a', 'zzz', false)).toBe('a');
    expect(toggleChip(null, 'zzz', false)).toBeNull();
  });

  it('drops a leading empty element first, like Dart', () => {
    expect(toggleChip(`${S}a`, 'b', true)).toBe(`a${S}b`);
  });

  it('does not mix up values that contain each other', () => {
    expect(toggleChip(`sci-fi${S}sci`, 'sci', false)).toBe('sci-fi');
  });
});

describe('buildYearChips', () => {
  it('lists library years in the given order with selected ones first', () => {
    const strip = buildYearChips([2024, 2023, 2022, 2021], `2022${S}2024`);
    // selected first (library order among them), then the rest
    expect(strip.chips).toEqual([
      { value: '2024', selected: true, inLibrary: true },
      { value: '2022', selected: true, inLibrary: true },
      { value: '2023', selected: false, inLibrary: true },
      { value: '2021', selected: false, inLibrary: true },
    ]);
    expect(strip.allSelected).toBe(false);
    expect(strip.toggleAllResult).toBe(`2024${S}2023${S}2022${S}2021`);
  });

  it('removes duplicates in the library list', () => {
    expect(values(buildYearChips([2022, 2022, 2021], null).chips)).toEqual(['2022', '2021']);
  });

  it('a selected year that left the library stays visible and selected, after the library years', () => {
    const strip = buildYearChips([2024, 2023], `1999${S}2023`);
    expect(strip.chips).toEqual([
      { value: '2023', selected: true, inLibrary: true },
      { value: '1999', selected: true, inLibrary: false },
      { value: '2024', selected: false, inLibrary: true },
    ]);
    // Dart compares with the library list only: the stray 1999 means not "all"
    expect(strip.allSelected).toBe(false);
  });

  it('select all is SET equality: any order lights it up and pressing it clears the filter', () => {
    const lib = [2024, 2023, 2022];
    const strip = buildYearChips(lib, `2022${S}2024${S}2023`);
    expect(strip.allSelected).toBe(true);
    expect(strip.toggleAllResult).toBeNull();
    expect(buildYearChips(lib, null).toggleAllResult).toBe(`2024${S}2023${S}2022`);
    expect(buildYearChips(lib, null).allSelected).toBe(false);
  });

  it('an empty library never lights select all and stores null, not an empty string', () => {
    const strip = buildYearChips([], null);
    expect(strip.chips).toEqual([]);
    expect(strip.allSelected).toBe(false);
    expect(strip.toggleAllResult).toBeNull();
  });

  it('ignores a selected entry that is not an integer (Dart would throw)', () => {
    expect(values(buildYearChips([2020], `abc${S}2020`).chips)).toEqual(['2020']);
  });

  it('does not modify its inputs', () => {
    const lib = [2022, 2021];
    buildYearChips(lib, '1999');
    expect(lib).toEqual([2022, 2021]);
  });
});

describe('buildTagChips', () => {
  it('orders all chips by lower-case, accent-free code units, selected first', () => {
    // keys: 'zebra', 'apple', 'eclair' ('Éclair'), 'banana'
    const strip = buildTagChips(['Zebra', 'apple', 'Éclair', 'Banana'], 'Zebra');
    expect(values(strip.chips)).toEqual(['Zebra', 'apple', 'Banana', 'Éclair']);
    expect(strip.chips[0]?.selected).toBe(true);
  });

  it('keeps selected tags that are not in the library, marked as such', () => {
    const strip = buildTagChips(['b', 'd'], `c${S}a`);
    expect(strip.chips).toEqual([
      { value: 'a', selected: true, inLibrary: false },
      { value: 'c', selected: true, inLibrary: false },
      { value: 'b', selected: false, inLibrary: true },
      { value: 'd', selected: false, inLibrary: true },
    ]);
  });

  it('select all is SET equality over the displayed list, in any selection order', () => {
    const strip = buildTagChips(['a', 'b', 'c'], `c${S}a${S}b`);
    expect(strip.allSelected).toBe(true);
    expect(strip.toggleAllResult).toBeNull();
  });

  it('as in Dart, a stray selected tag does not switch select all off (the displayed list includes it)', () => {
    const strip = buildTagChips(['a', 'b'], `z${S}a${S}b`);
    expect(strip.allSelected).toBe(true);
  });

  it('pressing select all with a partial selection selects the displayed list in chip order', () => {
    const strip = buildTagChips(['b', 'a'], `zz${S}a`);
    expect(strip.allSelected).toBe(false);
    expect(strip.toggleAllResult).toBe(`a${S}b${S}zz`);
  });

  it('no tags at all: nothing to select', () => {
    const strip = buildTagChips([], null);
    expect(strip.chips).toEqual([]);
    expect(strip.allSelected).toBe(false);
    expect(strip.toggleAllResult).toBeNull();
  });

  it('removes duplicate library tags and does not modify the input', () => {
    const lib = ['b', 'a', 'a'];
    expect(values(buildTagChips(lib, null).chips)).toEqual(['a', 'b']);
    expect(lib).toEqual(['b', 'a', 'a']);
  });
});
