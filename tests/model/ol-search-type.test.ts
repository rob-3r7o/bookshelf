import { describe, expect, it } from 'vitest';
import { OLSearchType } from '../../src/core/constants/enums/enums';

describe('OLSearchType', () => {
  it('keeps the Dart declaration order', () => {
    expect(Object.entries(OLSearchType)).toEqual([
      ['general', 0],
      ['title', 1],
      ['author', 2],
      ['isbn', 3],
      ['openlibraryId', 4],
    ]);
  });
});
