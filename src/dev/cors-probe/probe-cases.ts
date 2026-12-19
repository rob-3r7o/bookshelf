export type ProbeKind = 'json' | 'image';

export interface ProbeCase {
  id: string;
  label: string;
  kind: ProbeKind;
  url: string;
}

// Chosen from the live OpenLibrary search.json response for "the hobbit";
// OL24606821M was the returned edition with cover_i and ISBN-13 metadata.
export const probeCases: ProbeCase[] = [
  ...(['q', 'title', 'author', 'isbn'] as const).map((field) => ({
    id: `search-${field}`,
    label: `Search (${field})`,
    kind: 'json' as const,
    url: `https://openlibrary.org/search.json?${field}=${encodeURIComponent(field === 'author' ? 'J.R.R. Tolkien' : field === 'isbn' ? '9780618134700' : 'The Hobbit')}&limit=10&offset=0&mode=everything&fields=key,title,subtitle,author_key,author_name,editions,number_of_pages_median,first_publish_year,isbn,edition_key,cover_edition_key,cover_i`,
  })),
  {
    id: 'work',
    label: 'Work JSON',
    kind: 'json',
    url: 'https://openlibrary.org/works/OL27482W.json',
  },
  {
    id: 'work-editions',
    label: 'Work editions JSON',
    kind: 'json',
    url: 'https://openlibrary.org/works/OL27482W/editions.json?limit=24&offset=0',
  },
  {
    id: 'edition-work-quirk',
    label: 'Edition via /works (Dart quirk)',
    kind: 'json',
    url: 'https://openlibrary.org/works/OL24606821M.json',
  },
  {
    id: 'edition',
    label: 'Edition JSON',
    kind: 'json',
    url: 'https://openlibrary.org/books/OL24606821M.json',
  },
  {
    id: 'isbn',
    label: 'ISBN JSON',
    kind: 'json',
    url: 'https://openlibrary.org/isbn/9780618134700.json',
  },
  {
    id: 'author',
    label: 'Author JSON',
    kind: 'json',
    url: 'https://openlibrary.org/authors/OL26320A.json',
  },
  {
    id: 'cover-isbn',
    label: 'Cover by ISBN',
    kind: 'image',
    url: 'https://covers.openlibrary.org/b/isbn/9780618134700-L.jpg',
  },
  {
    id: 'cover-id',
    label: 'Cover by ID',
    kind: 'image',
    url: 'https://covers.openlibrary.org/b/id/14627509-L.jpg',
  },
  {
    id: 'cover-olid',
    label: 'Cover by OLID',
    kind: 'image',
    url: 'https://covers.openlibrary.org/b/olid/OL24606821M-M.jpg',
  },
];
