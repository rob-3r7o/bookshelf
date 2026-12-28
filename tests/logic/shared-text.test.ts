import { describe, expect, it } from 'vitest';
import { sharedSearch } from '../../src/logic/open-library/shared-text';
import { SHARED_TEXTS } from '../helpers/shared-texts';

const shared = (parts: Record<string, string>) => sharedSearch(new URLSearchParams(parts));

describe('what another app shares', () => {
  it.each(SHARED_TEXTS)('%s', (_, parts, expected) => {
    expect(shared(parts)).toEqual(expected);
  });

  it('is nothing for a bare link or no words', () => {
    expect(shared({ url: 'https://books.example/1' })).toBeNull();
    expect(shared({})).toBeNull();
  });
});
