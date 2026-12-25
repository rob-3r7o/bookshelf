import { describe, expect, it } from 'vitest';
import { cleanText, isbnIn, parseFeed } from '../../../scripts/discover/apple-feed';
import { entryOf, feedOf } from './feeds';

const TABLE = { id: 9001, title: 'The Long Table', author: 'Rosa Vidal' };

describe('a feed of Apple', () => {
  it('gives its books with what the app shows', () => {
    const feed = feedOf([
      entryOf({ ...TABLE, genre: '10049', picture: '9780306406157.jpg' }),
      entryOf({ id: 9002, title: 'Night Train North' }),
    ]);
    expect(parseFeed(feed)).toEqual([
      {
        id: '9001',
        title: 'The Long Table',
        author: 'Rosa Vidal',
        genre: '10049',
        genreName: 'Genre 10049',
        cover: 'Publication/v4/aa/bb/cc/9001/9780306406157.jpg',
        isbn: '9780306406157',
        publisher: 'Example House',
        released: '2026-11-10',
      },
      expect.objectContaining({ id: '9002', title: 'Night Train North' }),
    ]);
  });

  it('may have one book, which is no list, or none', () => {
    expect(parseFeed(feedOf([entryOf(TABLE)]))).toHaveLength(1);
    expect(parseFeed(feedOf([]))).toEqual([]);
  });

  it('is told from everything else', () => {
    for (const other of [null, 'text', [], {}, { feed: null }, { feed: [] }, { error: 'x' }])
      expect(parseFeed(other)).toBeNull();
  });

  it('keeps a book of which only number and title are known', () => {
    const { id, 'im:name': name } = entryOf(TABLE);
    expect(parseFeed(feedOf([{ id, 'im:name': name }]))).toEqual([
      { id: '9001', title: 'The Long Table', author: '', genre: '', genreName: '' },
    ]);
  });

  it.each<[string, Record<string, unknown>]>([
    ['title', { 'im:name': undefined }],
    ['title but spaces', { 'im:name': { label: ' &nbsp; ' } }],
    ['number', { id: { label: 'https://books.apple.com/it/book/id1' } }],
    ['number that is one', { id: { attributes: { 'im:id': 'x1' } } }],
  ])('loses a book without %s, and no other', (_, change) => {
    const feed = feedOf([{ ...entryOf(TABLE), ...change }, entryOf({ id: 9002, title: 'Boats' })]);
    expect(parseFeed(feed)!.map(({ id }) => id)).toEqual(['9002']);
  });

  it.each<[string, Record<string, unknown>]>([
    ['no pictures', { 'im:image': undefined }],
    ['pictures elsewhere', { 'im:image': [{ label: 'https://example.com/a/b/c/d.jpg' }] }],
    ['odd pictures', { 'im:image': [{ label: 5 }, null, 'x'] }],
    [
      'a way out',
      {
        'im:image': { label: 'https://is1-ssl.mzstatic.com/image/thumb/a/../../b.jpg/0x55bb.png' },
      },
    ],
  ])('has no cover with %s', (_, change) => {
    const [book] = parseFeed(feedOf([{ ...entryOf(TABLE), ...change }]))!;
    expect(book).toMatchObject({ title: 'The Long Table' });
    expect(book).not.toHaveProperty('cover');
  });

  it('has a cover when there is a single picture, or the older form of address', () => {
    const image = {
      label: 'https://is5-ssl.mzstatic.com/image/thumb/Publication/66/2e/6b/mzi.abc.jpg/0x55bb.png',
    };
    const [book] = parseFeed(feedOf([{ ...entryOf(TABLE), 'im:image': image }]))!;
    expect(book!.cover).toBe('Publication/66/2e/6b/mzi.abc.jpg');
  });

  it('has no day of release that is none', () => {
    for (const day of ['0000-00-00', 'soon', '']) {
      const [book] = parseFeed(feedOf([entryOf({ ...TABLE, released: day })]))!;
      expect(book).not.toHaveProperty('released');
    }
  });
});

describe('texts', () => {
  it.each([
    ['Salt &amp; Smoke', 'Salt & Smoke'],
    ['&#34;Sì&#34;&#xa0;disse', '"Sì" disse'],
    ['Rock &amp;#39;n&amp;#39; Roll', "Rock 'n' Roll"],
    ['&lt;b&gt;', '<b>'],
    ['AT&T; R&D &unknown; &#xZZ;', 'AT&T; R&D &unknown; &#xZZ;'],
    ['a&#x110000;&#xD800;b', 'ab'],
    ['  two\u00a0 spaces\n and\ta tab ', 'two spaces and a tab'],
    ['hid\u00adden\u200b \u202emarks\u202c\ufeff', 'hidden marks'],
    // One letter instead of a letter and an accent; signs that join letters stay.
    ['Ca\u0301lice', 'Cálice'],
    ['می\u200cخواهم', 'می\u200cخواهم'],
    ['勇者～12', '勇者～12'],
  ])('%j are cleaned', (text, clean) => expect(cleanText(text)).toBe(clean));
});

describe('the ISBN in the name of a picture', () => {
  it.each([
    ['9780306406157.jpg', '9780306406157'],
    ['9780306406157-001-X.jpeg', '9780306406157'],
    ['cover_9780306406157_FC.d.jpg', '9780306406157'],
    ['978-0-306-40615-7.jpg', '9780306406157'],
    // A wrong check digit, a longer number, a number that is no ISBN-13, no number.
    ['9780306406158.jpg', undefined],
    ['99780306406157.jpg', undefined],
    ['97803064061570.jpg', undefined],
    ['1230306406157.jpg', undefined],
    ['0306406152.jpg', undefined],
    ['cover.jpg', undefined],
  ])('%s: %s', (name, isbn) => expect(isbnIn(name)).toBe(isbn));
});
