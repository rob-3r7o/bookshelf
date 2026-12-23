import { describe, expect, it } from 'vitest';
import { OLSearchType } from '../../src/core/constants/enums/ol-search-type';
import { sharedSearch } from '../../src/logic/open-library/shared-text';

const shared = (parts: Record<string, string>) => sharedSearch(new URLSearchParams(parts));
const isbn = (q: string) => ({ q, type: OLSearchType.isbn });
const words = (q: string) => ({ q, type: OLSearchType.general });

describe('what another app shares', () => {
  it.each([
    [
      'ISBN-13 in a text',
      { text: 'A Garden, ISBN 978-0-306-40615-7 (2001)' },
      isbn('9780306406157'),
    ],
    ['ISBN-13 with spaces', { text: 'ISBN: 978 0 306 40615 7.' }, isbn('9780306406157')],
    [
      'ISBN-10 in a shop address',
      { url: 'https://shop.example/x/dp/0306406152?ref=9' },
      isbn('0306406152'),
    ],
    ['ISBN-10 ending in X', { text: 'https://shop.example/dp/080442957X' }, isbn('080442957X')],
    ['title and link', { title: 'A Garden', text: 'https://books.example/1' }, words('A Garden')],
    [
      'link inside the text',
      { text: 'Look: A Garden\nhttps://books.example/1' },
      words('Look: A Garden'),
    ],
    // Not ISBNs: wrong check digit, another product's code, a long number.
    ['wrong check digit', { text: 'A Garden 9780306406158' }, words('A Garden 9780306406158')],
    ['other product', { text: 'Tea 4006381333931' }, words('Tea 4006381333931')],
    [
      'part of a longer number',
      { text: 'Order 12303064061529999' },
      words('Order 12303064061529999'),
    ],
  ])('%s', (_, parts, expected) => {
    expect(shared(parts)).toEqual(expected);
  });

  it('is nothing for a bare link or no words', () => {
    expect(shared({ url: 'https://books.example/1' })).toBeNull();
    expect(shared({})).toBeNull();
  });
});
