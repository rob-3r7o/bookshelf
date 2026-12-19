# OpenLibrary recorded responses

Real, public responses from the OpenLibrary API, recorded on 2026-12-15 (pretty-printed, content
unchanged). They pin how the `ol-*` models parse what the API actually returns; the `@live`
suite re-checks them against the real API. Re-record by fetching the same URLs again.

Search URLs use the exact query shape of Openreads' `OpenLibraryService.getResults`
(`limit=10&offset=0&mode=everything&fields=key,title,subtitle,author_key,author_name,editions,number_of_pages_median,first_publish_year,isbn,edition_key,cover_edition_key,cover_i`).

| File                              | URL                                                                                                |
| --------------------------------- | -------------------------------------------------------------------------------------------------- |
| `search-q.json`                   | `/search.json?q=the%20hobbit&...`                                                                  |
| `search-title.json`               | `/search.json?title=dune&...`                                                                      |
| `search-author.json`              | `/search.json?author=ursula%20le%20guin&...`                                                       |
| `search-isbn.json`                | `/search.json?isbn=9780547928227&...`                                                              |
| `work-hobbit.json`                | `/works/OL27482W.json` (description is a `{type, value}` object)                                   |
| `work-fantastic-mr-fox.json`      | `/works/OL45804W.json` (description is a plain string)                                             |
| `edition-fantastic-mr-fox.json`   | `/books/OL7353617M.json` (authors, `covers` containing `-1`)                                       |
| `edition-hardcover.json`          | `/books/OL8479203M.json` (`physical_format: "Hardcover"`)                                          |
| `edition-hobbit-mass-market.json` | `/books/OL51711263M.json` (`physical_format: "mass market paperback"`, lower case)                 |
| `isbn-9780547928227.json`         | `/isbn/9780547928227.json` (302 to `/books/OL33891995M.json`, redirect followed like Dart's `get`) |
| `author-tolkien.json`             | `/authors/OL26320A.json` (bio is a `{type, value}` object)                                         |
| `author-twain.json`               | `/authors/OL18319A.json` (bio is a plain string)                                                   |

Only the first `limit=10` search docs are present as returned; the extra `editions` object in each
doc is not read by the Dart model and is kept as recorded.

## Synthetic fixtures (not recorded)

| File                           | Models                                                                                                                                                                                                          |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `work-editions-synthetic.json` | One page of `/works/<OL…W>/editions.json?limit=5&offset=0` (`links`, `size`, `entries[]`), shape taken from the live endpoint; invented editions, one non-object entry and one entry with a wrongly typed field |
