# The catalogue

`v1/books.json` has the books that Discover knows, and for each of them the books that its readers
like too. The app works out its suggestions from it on the device. `catalogue.ts` makes it once a
month; [`src/model/discover/catalogue.ts`](../../src/model/discover/catalogue.ts) describes and
checks the format.

```sh
node scripts/discover/catalogue.ts <folder>
```

The folder may have the last `v1/books.json` and `state/catalogue.json`; both are written there again.
The options are at the top of `catalogue.ts`. The report that is printed at the end has numbers, what
was left out and why, and some books with their neighbours.

## Sources

| Source                                                       | What for                                                                       |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| [goodbooks-10k](https://github.com/zygmuntz/goodbooks-10k)   | 10,000 books with six million ratings of 53,424 readers, from 2017; the genres |
| [Open Library](https://openlibrary.org/developers/api)       | The work of every book, covers, pages, subjects, and all books since 2017      |
| [Wikidata](https://www.wikidata.org/wiki/Special:MyLanguage) | Titles in Italian, German, French and Spanish, first years, series             |

The file is under the licence of goodbooks-10k, CC BY-SA 4.0.

## How it is made

1. **The work of every rated book** (`match.ts`, `find-works.ts`): among the 70,000 works that readers
   of Open Library have on their lists most, then by the ISBN, then by title and author. Both have to
   agree: a wrong work brings a wrong cover and wrong titles, so in doubt the book is left out. No two
   books have the same work.
2. **The other books** (`choose.ts`, `more-books.ts`). The rated ones show what a well-known book looks
   like, and the others are ranked by that. Since the ratings end in 2017, every year after 2013 is
   filled up to the same number of books. For each of the four languages there are books that were
   never translated into English, by authors who write in that language.
3. **What is said about each** (`details.ts`, `titles.ts`, `genre-table.ts`): the English title, short
   where the short form is how the book is known; titles in the four languages from Wikidata, else from
   an edition; never one that belongs to another book of the author.
4. **The neighbours** (`also-liked.ts`, `content.ts`, `neighbours.ts`): the readers who gave a book 4 or
   5 stars, and what they like more than all readers do. Books that nobody has rated get what the
   readers of the most similar rated books like, and the well-known books lead to some of them. Of a
   series a list names only the volume that people begin with, or the next one: the app suggests no
   others.
5. **The size**: at most 1.45 MB with gzip. The least likely books are left out until it fits.

Weights have one scale for the whole file: a weak link of one book is as weak as that of another.

## Between two runs

`state/catalogue.json` keeps what was found: which work a book is, and what Wikidata and the editions say.
A sixth of it is asked again every month. Without it the first run needs about an hour and asks
only what fits into its time; the next one goes on. When less than 85% of the books, titles, covers or
neighbours are left, the old file stays and the run fails: something has changed at one of the sources.

## Is it good?

- `--leave-out 3000` learns without 3,000 readers and writes what they rated to `readers.json`;
  `node scripts/discover/evaluate.ts <folder>` then measures how many of their books the engine finds.
- Read the samples in the report. Numbers do not tell whether a list makes sense.
