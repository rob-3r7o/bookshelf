import { GENRES } from '../../../src/model/discover/genres';
import { describe, expect, it } from 'vitest';
import { BookFormat } from '../../../src/core/constants/enums/book-format';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import { OLSearchType } from '../../../src/core/constants/enums/ol-search-type';
import {
  fromPrefillParams,
  manualPrefillParams,
  toPrefillParams,
} from '../../../src/logic/open-library/prefill-params';
import { bookFromEdition, bookFromWorkDoc } from '../../../src/logic/open-library/map-book';
import { OLEditionResult } from '../../../src/model/ol-edition-result';
import { OLSearchResultDoc } from '../../../src/model/ol-search-result';
import { isValidText } from '../../../src/logic/open-library/form-limits';
import { CLOCK_MS, defaults } from './helpers';

function roundTrip(prefill: Parameters<typeof toPrefillParams>[0]) {
  return fromPrefillParams(toPrefillParams(prefill), defaults);
}

describe('round trip', () => {
  it('a work-card prefill survives the URL', () => {
    const prefill = bookFromWorkDoc(
      OLSearchResultDoc.fromJSON({
        key: '/works/OL27482W',
        title: 'The Hobbit: or & there + back #again',
        subtitle: 'Ünïcode — “quotes”',
        author_name: ['J.R.R. Tolkien', 'Other'],
        number_of_pages_median: 310,
        first_publish_year: 1937,
        isbn: ['9780547928227'],
        cover_i: 14627509,
      }),
      { ...defaults, status: BookStatus.forLater },
    );
    const back = roundTrip(prefill);
    expect(back.prefilled).toBe(true);
    expect(back.coverId).toBe(14627509);
    expect(back.work).toBe('OL27482W');
    for (const key of [
      'title',
      'subtitle',
      'author',
      'pages',
      'isbn',
      'olid',
      'publicationYear',
      'publisher',
      'bookFormat',
      'status',
    ] as const) {
      expect(back.book[key], key).toEqual(prefill.book[key]);
    }
    expect(back.book.tags).toBe('a|||||b');
    expect(back.book.dateAdded.epochMs).toBe(CLOCK_MS);
  });

  it('an edition prefill survives the URL, including a hardcover format and a negative year', () => {
    const prefill = bookFromEdition(
      OLEditionResult.fromJSON({
        title: 'Edition',
        publishers: ['Pub'],
        physical_format: 'Hardcover',
        publish_date: '1999',
        covers: [-1, 5],
        works: [{ key: '/works/OL5W' }],
        key: '/books/OL9M',
        isbn_10: ['0140328726'],
      }),
      defaults,
      { author: 'A, B' },
    );
    const back = roundTrip(prefill);
    expect(back.book.bookFormat).toBe(BookFormat.hardcover);
    expect(back.book.publisher).toBe('Pub');
    expect(back.book.publicationYear).toBe(1999);
    expect(back.book.olid).toBe('OL9M');
    expect(back.coverId).toBe(5);
    expect(back.work).toBe('OL5W');

    const bc = bookFromWorkDoc(
      OLSearchResultDoc.fromJSON({ title: 'Old', first_publish_year: -300 }),
      defaults,
    );
    expect(roundTrip(bc).book.publicationYear).toBe(-300);
  });

  it('the URL text is stable and readable', () => {
    const prefill = bookFromWorkDoc(
      OLSearchResultDoc.fromJSON({ key: '/works/OL1W', title: 'A & B', cover_i: 3 }),
      defaults,
    );
    expect(toPrefillParams(prefill).toString()).toBe(
      'status=in-progress&title=A+%26+B&olid=OL1W&format=ebook&coverId=3&work=OL1W',
    );
  });

  it('blank fields are left out and come back as blank', () => {
    const prefill = bookFromWorkDoc(OLSearchResultDoc.fromJSON({ title: '  ' }), defaults);
    expect(toPrefillParams(prefill).toString()).toBe('status=in-progress&format=ebook');
    const back = roundTrip(prefill);
    expect(back.prefilled).toBe(false);
    expect(back.book.title).toBe('');
    expect(back.book.subtitle).toBeNull();
  });
});

describe('fromPrefillParams without or with partial parameters', () => {
  it('no parameters: a blank draft from the defaults, not prefilled', () => {
    const r = fromPrefillParams('', defaults);
    expect(r.prefilled).toBe(false);
    expect(r.book.status).toBe(defaults.status);
    expect(r.book.bookFormat).toBe(BookFormat.ebook);
    expect(r.book.tags).toBe('a|||||b');
    expect(r.book.title).toBe('');
    expect(r.coverId).toBeNull();
    expect(r.work).toBeNull();
  });

  it('status alone picks the list but is not a prefill', () => {
    const r = fromPrefillParams('status=unfinished', defaults);
    expect(r.book.status).toBe(BookStatus.unfinished);
    expect(r.prefilled).toBe(false);
    expect(fromPrefillParams('status=bogus', defaults).book.status).toBe(defaults.status);
    expect(fromPrefillParams('status=3', defaults).book.status).toBe(defaults.status);
  });

  it('accepts a string or URLSearchParams and reads only the first of repeated names', () => {
    const r = fromPrefillParams(new URLSearchParams('title=First&title=Second'), defaults);
    expect(r.book.title).toBe('First');
  });

  it('the manual-add parameters: title, author or isbn by search mode', () => {
    const read = (type: OLSearchType, text: string) =>
      fromPrefillParams(manualPrefillParams(type, text, BookStatus.read), defaults).book;
    expect(read(OLSearchType.title, 'Dune').title).toBe('Dune');
    expect(read(OLSearchType.author, 'Le Guin').author).toBe('Le Guin');
    expect(read(OLSearchType.isbn, '978-0').isbn).toBe('978-0');
    expect(read(OLSearchType.general, 'whatever').title).toBe('');
    expect(read(OLSearchType.openlibraryId, 'OL1M').title).toBe('');
    expect(read(OLSearchType.title, 'A&b#c').title).toBe('A&b#c');
    expect(read(OLSearchType.title, 'x'.repeat(400)).title).toHaveLength(255);
    expect(manualPrefillParams(OLSearchType.title, '   ', BookStatus.read).toString()).toBe(
      'status=read',
    );
  });
});

describe('validation of hostile or overlong values', () => {
  const one = (query: string) => fromPrefillParams(query, defaults);
  const enc = encodeURIComponent;

  it('text fields keep exactly the form limits and drop anything longer', () => {
    expect(one(`title=${'x'.repeat(255)}`).book.title).toHaveLength(255);
    expect(one(`title=${'x'.repeat(256)}`).book.title).toBe('');
    expect(one(`subtitle=${'x'.repeat(256)}`).book.subtitle).toBeNull();
    expect(one(`author=${'x'.repeat(256)}`).book.author).toBe('');
    expect(one(`publisher=${'x'.repeat(256)}`).book.publisher).toBeNull();
    expect(one(`isbn=${'1'.repeat(20)}`).book.isbn).toHaveLength(20);
    expect(one(`isbn=${'1'.repeat(21)}`).book.isbn).toBeNull();
    expect(one(`olid=OL${'1'.repeat(19)}W`).book.olid).toBeNull();
  });

  it('control characters, blank values and lone surrogates are dropped', () => {
    expect(one(`title=${enc('a\nb')}`).book.title).toBe('');
    expect(one(`title=${enc('a\u0000b')}`).book.title).toBe('');
    expect(one(`title=${enc('a\tb')}`).book.title).toBe('');
    expect(one(`title=${enc('a\u2028b')}`).book.title).toBe('');
    expect(one(`title=${enc('a\u0085b')}`).book.title).toBe('');
    expect(one('title=').book.title).toBe('');
    expect(one('title=+++').book.title).toBe('');
    expect(one(`title=${enc('😀 ok')}`).book.title).toBe('😀 ok');
  });

  it('isValidText rejects lone surrogates (URLSearchParams itself turns them into U+FFFD)', () => {
    expect(isValidText('a\ud800b', 255)).toBe(false);
    expect(isValidText('a\udc00b', 255)).toBe(false);
    expect(isValidText('😀', 255)).toBe(true);
  });

  it('markup and script-like text is kept as plain text (React escapes it), not interpreted', () => {
    expect(one(`title=${enc('<img src=x onerror=alert(1)>')}`).book.title).toBe(
      '<img src=x onerror=alert(1)>',
    );
  });

  it('numbers must be plain digits within the field limits', () => {
    expect(one('pages=310').book.pages).toBe(310);
    expect(one('pages=9999999999').book.pages).toBe(9999999999);
    for (const bad of ['', '-5', '1.5', '1e3', '12345678901', 'abc', '0x10', '%20', '１２３']) {
      expect(one(`pages=${enc(bad)}`).book.pages, bad).toBeNull();
    }
    expect(one('year=1937').book.publicationYear).toBe(1937);
    expect(one('year=-300').book.publicationYear).toBe(-300);
    for (const bad of ['', '-', '12345', '-12345', '19.5', '--5', 'x', '+1937', '-0']) {
      expect(one(`year=${enc(bad)}`).book.publicationYear, bad).toBeNull();
    }
  });

  it('olid, work and coverId must have the exact shape', () => {
    expect(one('olid=OL27482W').book.olid).toBe('OL27482W');
    expect(one('olid=OL7353617M').book.olid).toBe('OL7353617M');
    for (const bad of [
      'x',
      'OL0W',
      'ol1w',
      'OL1',
      '../x',
      'OL1W%20',
      'OL1X',
      'OL1A',
      'OL1',
      'OL1MM',
      'OL26320A',
      'OL1234567890123456W', // 16 digits: more than the shared validators allow
    ]) {
      expect(one(`olid=${enc(bad)}`).book.olid, bad).toBeNull();
    }
    expect(one('work=OL1W').work).toBe('OL1W');
    expect(one('work=%2Fworks%2FOL1W').work).toBe('OL1W');
    for (const bad of ['OL1M', '../../x', 'OL1W/editions', '@evil.example', 'OL1W?x=1', '']) {
      expect(one(`work=${enc(bad)}`).work, bad).toBeNull();
    }
    expect(one('coverId=14627509').coverId).toBe(14627509);
    for (const bad of ['0', '-1', '01', '1.5', 'abc', '1'.repeat(16), '', '1e5']) {
      expect(one(`coverId=${bad}`).coverId, bad).toBeNull();
    }
  });

  it('format must be a known type', () => {
    expect(one('format=audiobook').book.bookFormat).toBe(BookFormat.audiobook);
    for (const bad of ['3', 'Hardcover', 'comic', '', 'constructor', '__proto__']) {
      expect(one(`format=${bad}`).book.bookFormat, bad).toBe(defaults.bookFormat);
    }
  });

  it('any valid field marks the form as prefilled, invalid ones do not', () => {
    expect(one('title=x').prefilled).toBe(true);
    expect(one('coverId=5').prefilled).toBe(true);
    expect(one('work=OL1W').prefilled).toBe(true);
    expect(one('pages=1').prefilled).toBe(true);
    expect(one(`title=${'x'.repeat(300)}&pages=abc&work=zzz`).prefilled).toBe(false);
  });

  it('unknown parameters are ignored', () => {
    const r = one('title=T&redirect=http://evil.example&description=injected&id=5&uuid=x');
    expect(r.book.title).toBe('T');
    expect(r.book.id).toBeNull();
    expect(r.book.uuid).toBeNull();
    expect(r.book.description).toBeNull();
  });
});

describe('toPrefillParams clips to the limits, so its output always validates', () => {
  it('cuts long text without splitting a surrogate pair', () => {
    const book = bookFromWorkDoc(
      OLSearchResultDoc.fromJSON({ title: `${'x'.repeat(254)}😀tail`, subtitle: 'ok\nline' }),
      defaults,
    ).book;
    const params = toPrefillParams({ book, coverId: null, work: null });
    expect(params.get('title')).toBe('x'.repeat(254));
    expect(params.get('subtitle')).toBe('ok line');
    expect(fromPrefillParams(params, defaults).book.title).toBe('x'.repeat(254));
  });

  it('a long author list loses whole names from the end', () => {
    const names = Array.from({ length: 60 }, (_, i) => `Author Number ${i}`);
    const book = bookFromWorkDoc(
      OLSearchResultDoc.fromJSON({ title: 'T', author_name: names }),
      defaults,
    ).book;
    const author = toPrefillParams({ book, coverId: null, work: null }).get('author') ?? '';
    expect(author.length).toBeLessThanOrEqual(255);
    expect(author.startsWith('Author Number 0, Author Number 1,')).toBe(true);
    expect(author.endsWith(', ')).toBe(false);
    expect(names.join(', ').startsWith(author)).toBe(true);
    expect(names.join(', ').charAt(author.length)).toBe(',');
    expect(
      fromPrefillParams(toPrefillParams({ book, coverId: null, work: null }), defaults).book.author,
    ).toBe(author);
  });

  it('a single overlong author name is cut', () => {
    const book = bookFromWorkDoc(
      OLSearchResultDoc.fromJSON({ author_name: ['y'.repeat(400)] }),
      defaults,
    ).book;
    expect(toPrefillParams({ book, coverId: null, work: null }).get('author')).toHaveLength(255);
  });

  it('does not write an olid that is not a work or edition id', () => {
    for (const olid of ['OL1X', 'OL26320A', 'junk', '']) {
      const book = bookFromWorkDoc(
        OLSearchResultDoc.fromJSON({ title: 'T', key: `/works/${olid}` }),
        defaults,
      ).book;
      expect(book.olid).toBe(olid);
      expect(toPrefillParams({ book, coverId: null, work: null }).has('olid'), olid).toBe(false);
    }
  });

  it('skips invalid cover id, work and out-of-range pages', () => {
    const book = bookFromWorkDoc(
      OLSearchResultDoc.fromJSON({ title: 'T', number_of_pages_median: 12345678901 }),
      defaults,
    ).book;
    const params = toPrefillParams({ book, coverId: -1, work: '../x' });
    expect(params.has('coverId')).toBe(false);
    expect(params.has('work')).toBe(false);
    expect(params.has('pages')).toBe(false);
  });
});

describe('genres', () => {
  it('travel by their keys; anything else is left out', () => {
    const prefill = {
      ...fromPrefillParams('title=T', defaults),
      genres: ['crime', 'fantasy'] as const,
    };
    const params = toPrefillParams(prefill);
    expect(params.get('genres')).toBe('crime,fantasy');
    expect(fromPrefillParams(params, defaults).genres).toEqual(['fantasy', 'crime']);
    for (const none of ['genres=', 'genres=c%3AMine,g%3Afantasy,Fantasy,%3Cb%3E', 'title=T'])
      expect(fromPrefillParams(none, defaults).genres, none).toEqual([]);
    expect(fromPrefillParams(`genres=${GENRES.join()}`, defaults).genres).toHaveLength(4);
    expect(toPrefillParams({ ...prefill, genres: [] }).has('genres')).toBe(false);
  });
});
