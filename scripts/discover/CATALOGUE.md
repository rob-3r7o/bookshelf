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
| [Wikidata](https://www.wikidata.org/wiki/Special:MyLanguage) | Titles in Italian, German, French and Spanish, first years, series, pen names  |

The file is under the licence of goodbooks-10k, CC BY-SA 4.0.

## How it is made

1. **The work of every rated book** (`match.ts`, `find-works.ts`): among the 70,000 works that readers
   of Open Library have on their lists most, then by the ISBN, then by title and author. Both have to
   agree: a wrong work brings a wrong cover and wrong titles, so in doubt the book is left out. No two
   books have the same work. The titles of the editions are asked for only where the work's own title
   finds nothing: they are what takes Open Library so long.
2. **The other books** (`choose.ts`, `more-books.ts`). The rated ones show what a well-known book looks
   like, and the others are ranked by that. Since the ratings end in 2017, every year after 2013 is
   filled up to the same number of books. For each of the four languages there are books that were
   never translated into English, by authors who write in that language. Not taken are schoolbooks,
   summaries, sets of volumes, collected works, leaflets and erotica, nor anything written by the
   ideologues of National Socialism and racism (`IDEOLOGUES` in `more-books.ts`, by the whole name).
   The report names every title that this last list removes, since others may have the same name.
3. **What is said about each** (`details.ts`, `titles.ts`, `genre-table.ts`): the English title, short
   where the short form is how the book is known; titles in the four languages from the Wikipedia of
   that language, then from Wikidata, else from an edition; never one that belongs to another book of the
   author. Wikidata finds a rated book by Goodreads' number of the work, which the ratings have. Open
   Library's number is for the others: a well-known book often has several works there, and Wikidata the
   number of only one. The cover is the one that
   Open Library shows for the work. Only when that is of a translation is it the one of the English
   edition: compared side by side, the covers of single editions are more often title pages, library
   bindings and photographs of a book on a table.
4. **Whose book it is** (`pen-names.ts`). Open Library has one number for a person, whatever the name on the
   cover. A rated book shows the name in the ratings, another one the name that its series came out
   under ("In Death" is by J.D. Robb), else the person's main name. Where Wikidata says that two names
   are one person, the file has the pair (`pen`) and the app finds the book by both.
5. **The neighbours** (`also-liked.ts`, `content.ts`, `neighbours.ts`): the readers who gave a book 4 or
   5 stars, and what they like more than all readers do. Books that nobody has rated get what the
   readers of the most similar rated books like, and the well-known books lead to some of them. Of a
   series a list names only the volume that people begin with, or the next one: the app suggests no
   others.
6. **The size**: at most 1.5 MB as the site sends it. The least likely books are left out until it fits.

Weights have one scale for the whole file: a weak link of one book is as weak as that of another.

## Between two runs

`state/catalogue.json` keeps what was found: which work a book is, and what Wikidata and the editions say.
A sixth of it is asked again every month.

Which work each rated book is stands in `rated-works.csv` as well (number in the ratings, number of the
work): what many runs have found, for a run that begins with nothing. The state goes before it, and
`BY_HAND` in `find-works.ts` before both. A work that Open Library no longer has is looked for again. To
write the file anew from a state: `node scripts/discover/rated-works.ts <folder>/state/catalogue.json`.

`node scripts/discover/compare.ts <old books.json> <new books.json>` lists what is different: books,
titles, authors, covers, and what is for children. Please read it before the app shows a file that
nobody has seen.

The daily job calls the script with `--when-due`: it does nothing as long as there is a catalogue of
this month. A run by hand can ask for a new one at any time.

## Protection

Anybody can edit Open Library, and nobody reads the file before it is online. So nothing depends on a
reader (`guard.ts`, `choose.ts`):

- A book that is not among the ratings is left out for a slur in its subjects or its author's name, for
  one or a crude word in its title unless something else speaks for the book, and for nude photographs.
- It needs something that nobody makes with a few clicks: a second edition, an item of Wikidata, an
  author who is known, 50 readers, or 20 after three years. An ISBN and stars do not count.
- Every title from Wikidata or an edition, also of rated books, is tested for slurs, keyboard mash and
  bare ISBNs. What is not fit is dropped, not the book.
- "Children" and "young adult" are only said of a book for its own subjects or shelves, never because of
  its author.

- A translated title that only one source has, a label of Wikidata or a single edition, is not shown when
  it is new or has changed (`new-titles.ts`). The state remembers it, and the old one stays. After 25 days
  the source is asked again, and shown if it still says the same. The title of a Wikipedia article is
  shown at once, and so is one that two sources have. The same holds for the title of a book that is in
  the file already, unless the ratings have it. The first file shows everything: please read it.
  When the first one was made with questions left open, start the workflow by hand and choose "now, and
  show new titles at once" (`--titles-at-once`) to fill the gaps without the wait. Only do that when
  somebody reads the new titles: the report has the first 200, `compare.ts` all.

`by-hand.ts` is the list of what somebody has found all the same: works never to be shown, titles and
names set right, translated titles, wrong titles of a source, works without a
usable cover, genres, years, items of Wikidata that are about another book, and real books that
nothing speaks for yet: those only while the work has the title and the author of the list. One line there, and a run by hand with "now".

The report of every run names what these rules left out, the books that are new, the titles that have
changed, and those that wait. Please read it.

## When a source is in trouble

- Open Library gives up on a question after ten seconds. A question that fails is asked again in halves
  and then in quarters, after all the others; what is still open is left to the next run, and the
  report says how much that is. With more than 1,000 answers missing, the next catalogue is made
  after a week and not after a month.
- Now and then its answer is empty although it knows the books. So a question also names one that every
  source surely has (`witness.ts`): when even that is missing, it was no answer.
- Questions are also left to the next run when the time is up (`--minutes`), and when a server fails so often that nothing more
  is asked of it. At GitHub that is after 180 minutes: the last question and the writing need the rest
  of the step's 220. Mostly it is done long before; when Open Library is slow, a first run is not.
- Without the lists of the most read works, or with less than 80% of what Wikidata knows, there is no
  new catalogue. What was learned is kept, the old file stays, and the next day tries again.
- Nor is there one when less than 85% of the books, titles, covers or neighbours are left: something has
  changed at one of the sources. If that is right, start the workflow by hand and choose "now, even with
  much less in it" (`--anyway`).

## Is it good?

- `--leave-out 3000` learns without 3,000 readers and writes what they rated to `readers.json`;
  `node scripts/discover/evaluate.ts <folder>` then measures how many of their books the engine finds.
- Read the samples in the report. Numbers do not tell whether a list makes sense.
