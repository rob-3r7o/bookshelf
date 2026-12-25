// Made-up feeds in the form of Apple's, for the tests of the daily job.
export interface EntrySpec {
  id: number | string;
  title: string;
  author?: string;
  /** Apple's number of the genre. */
  genre?: string;
  /** The last part of the picture's address. */
  picture?: string;
  released?: string;
}

const label = (text: string) => ({ label: text });
const pictures = (id: number | string, name: string) =>
  [55, 60, 170].map((height) => ({
    label: `https://is1-ssl.mzstatic.com/image/thumb/Publication/v4/aa/bb/cc/${id}/${name}/0x${height}bb.png`,
    attributes: { height: String(height) },
  }));

export const entryOf = ({
  id,
  title,
  author = 'Ann Lee',
  genre = '9031',
  picture = 'cover.jpg',
  released = '2026-11-10',
}: EntrySpec): Record<string, unknown> => ({
  'im:name': label(title),
  'im:image': pictures(id, picture),
  summary: label('A long text&#xa0;that nobody needs.'),
  'im:price': { label: '12,99 €', attributes: { amount: '12.99', currency: 'EUR' } },
  'im:contentType': { attributes: { term: 'MZRssItemTypeIdentifier.Book' } },
  title: label(`${title} - ${author}`),
  'im:publisher': label('Example House'),
  link: { attributes: { rel: 'alternate', href: `https://books.apple.com/it/book/id${id}?uo=2` } },
  id: {
    label: `https://books.apple.com/it/book/id${id}?uo=2`,
    attributes: { 'im:id': String(id) },
  },
  'im:artist': { label: author, attributes: { href: 'https://itunes.apple.com/it/artist/1' } },
  category: { attributes: { 'im:id': genre, term: `Genre ${genre}`, label: 'Genere' } },
  'im:releaseDate': { label: `${released}T00:00:00-07:00`, attributes: { label: released } },
});

/** Like XML turned into JSON: one entry is no list, and none is missing. */
export function feedOf(entries: readonly Record<string, unknown>[]): { feed: object } {
  const entry = entries.length > 1 ? entries : entries[0];
  return {
    feed: {
      author: { name: label('iTunes Store'), uri: label('http://www.apple.com/it/itunes/') },
      ...(entry === undefined ? {} : { entry }),
      updated: label('2026-12-24T16:28:09-07:00'),
      title: label('iTunes Store: Top'),
    },
  };
}
