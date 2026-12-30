# Bookshelf

A web app to keep track of the books you read: finished, in progress, for later and unfinished, with
ratings, notes, tags, reading dates, progress, series and quotes. It works offline, on phones and computers, and can be
installed. There is no account and no server: the library is stored in your browser, so make backups.

## Adding books

Search Open Library by text, title, author or ISBN, then choose an edition to prefill a new-book
form. Open Library search, edition details and ISBN cover lookup require an internet connection;
manual book entry and the rest of the library work offline. The barcode scanner can look up an ISBN
or let you add it manually. Cover options include loading an image from your device, cropping and
rotating it, editing the current cover, loading a cover from Open Library by ISBN, or searching for
one online. Books with covers but no blurhash are backfilled in the background. Covers missing from
books with an ISBN can be downloaded from Settings.

A form you have not saved is kept on the device for a day: if the app is closed meanwhile, as phones
do with apps in the background, it offers to continue where you were.

### Searching for a cover online

Openreads shows DuckDuckGo's pictures, which a web page is not allowed to read. "Search online for the
cover" asks these instead:

- **By the book's ISBN**: Amazon, Penguin Random House and Casa del Libro.
- **By title and author, or the words you type**: Apple Books and Open Library. These covers are often
  of another edition.

If none fits, "Search the web" opens the picture search of DuckDuckGo, Google or Bing in a new tab;
copy a picture there and press "Paste cover".

Nothing is asked before you have agreed to a notice. The shops learn the ISBN or the words, and your
IP address as with every request; no cookies are sent, and the page you come from is not told. The
search engine gets your words only when you press its button. There is no server of ours in between.
The addresses used at Amazon, Penguin Random House and Casa del Libro are not official services and may
stop working.

## Progress, series and quotes

- **Progress.** Note the page or the percentage you have reached in a book. The app shows how far you
  are and when you are likely to finish, from your pace over the last 30 days at most.
- **Series.** A book can have a series and a number in it. A page lists all series and says what to
  read next in each; a series shows its books in reading order. Goodreads imports take the series
  out of titles such as "Title (Series, #2)".
- **Quotes.** Save passages from a book, with the page if you like. A page has all of them and searches
  them by their words, title or author.

Openreads has none of these, nor monthly goals. It can read a backup that contains them, but leaves
them out, so they are lost if you go on in Openreads and come back with a backup from there.

## Discover

Suggestions for what to read next, made on your device: your library is not sent anywhere. Each
suggestion says why it is there.

- **What it shows.** Books that fit what you have read, what to read next from your own list, the next
  volumes of your series, more by authors you like, books climbing the charts of your country, the
  charts themselves, books read a lot this week and new books near your taste.
- **Filters.** By genre, length and year, and only authors who are new to you.
- **Search.** The magnifying glass searches all of Open Library, not only the suggestions. What you add
  from there starts on the "For later" list.
- **On every book.** "For later" adds it at once, without a form, and can be undone; "I've read it"
  opens the filled-in form; "Not interested" hides it.
- **Offline.** What was loaded once is kept on the device and works without a connection.
- **Opening the app.** Settings → "Open the app with" chooses the books or Discover. Going to Books
  afterwards stays in Books.

What is loaded, and from where:

- **The data site**, <https://data.bookshelf-1ep.pages.dev>: the catalogue of books, the charts of the
  country you chose and the list of the week, when you open Discover. These are the same files for
  everybody, and a daily job ([`scripts/discover`](scripts/discover/README.md)) refreshes them. The app
  looks for newer ones after 3 hours at the earliest, and downloads the catalogue, about 1.5 MB, only
  when it has changed.
- **Open Library and Apple**: the covers of the suggestions you see, and the description of one whose
  page you open. They learn which picture or book is asked for, as with every request, but not what is
  in your library: your own books are shown with the cover and description they have there.

The files of the data site are kept in the browser's cache storage under the name
`bookshelf-discover`, with the charts of the last three countries at most. They are the copy that works
offline, they hold nothing about you, and they are not part of a backup; if they are deleted, they are
downloaded again. To use another data site, build the app with `VITE_DISCOVER_DATA_URL`.

The data has a licence of its own,
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), and is not part of this repository.
It is made from:

- the ratings of [goodbooks-10k](https://github.com/zygmuntz/goodbooks-10k) by Zygmunt Zając (CC BY-SA 4.0, changed);
- [Open Library](https://openlibrary.org) and [Wikidata](https://www.wikidata.org);
- the charts of Apple Books.

## Statistics and goals

Statistics and yearly reading goals, computed on your device and available offline once the app is
installed.

- **What counts.** Each finished reading of a book that is currently marked Finished counts, so a
  book read twice counts twice. A Finished book with no readings at all counts once in the All
  totals and in no year. A reading without a finish date adds nothing to the totals, only to the
  All averages and records.
  Pages come from the book as it is now. These are the rules of Openreads.
- **Charts.** Finished books and pages by month, stacked by paper, e-book and audiobook, each with a
  data table. Negative page counts from imported data are drawn below zero, not hidden.
- **Goals.** A books goal, a pages goal or both for each year, and the same for each month: the card
  shows this month's progress and how many months reached the goal. Changing or removing a goal asks
  for confirmation.
- **Pace.** For the current year, how far a goal is ahead of or behind an even pace. Today does not
  count yet, and less than one book or page counts as on schedule.
- **Reading habits.** The authors and tags you read most, pages a day while reading a book, months in a
  row with a finished book, and days in a row with progress noted.
- **Comparing years.** A year can be compared with another: totals, averages and finished books by
  month. While one of them is not over, books are also counted up to the same day in both.
- **Year summary.** A 1080×1920 PNG poster to download, or to share where the browser supports
  sharing files. It shows up to 52 books; its totals cover the whole year. "Show only books with
  covers" goes by the book's cover flag, so a cover file that cannot be read shows a title tile and
  the counts stay the same. The poster has its own language choice.

Performance and bundle measurements: [docs/phase-4-p4-9-results.md](docs/phase-4-p4-9-results.md).
Which file ports which Dart file: [docs/port-map.md](docs/port-map.md).

## Settings and your data

The default format and tags of new books, the order of the book lists, missing covers,
backup and restore, appearance, language, the page the app opens with, diagnostics, and third-party
licences are in Settings.

- **Backup and restore.** A backup is a `.backup` file in the Openreads format, with the books,
  their covers, the reading goals and the app's settings (theme, rating style, lists, sort order,
  display, default format and tags, and what you chose for Discover; not filters or the language).
  Openreads ignores the settings.
  You choose where to save it in Chrome, Edge and similar browsers, on a computer and on Android;
  Firefox and Safari put it with their downloads, unless their settings make them ask. It can also
  be shared where the browser can. Restoring accepts Openreads and Bookshelf backups and replaces the whole library;
  first a safety copy of the current one is kept in the browser, which you can save or restore.
  Backups are not automatic: a reminder on Home asks for one when the library has changed and the
  last backup is over 30 days old or was never made. It can be turned off.
- **CSV.** Export to CSV, or import from Openreads, Goodreads, BookWyrm or StoryGraph. A summary
  comes first, and books that seem to be in the library already are skipped unless you say
  otherwise. The last import can be undone for 30 days: its books are removed, except those you have
  changed since or given a cover of your own.
- **Appearance.** Light, dark or system theme, AMOLED black, an accent colour, 15 fonts and the
  rating as stars or a number. Ratings go from 0.1 to 5 stars, in tenths. A font is downloaded when you choose it, then works offline.
- **Missing covers.** Downloaded from Open Library, by edition when the book has one, else by ISBN.
  Open Library allows about 100 requests by ISBN every 5 minutes, so a large library takes a while:
  the app waits and continues by itself while it is open. A switch, off by default, also asks Amazon,
  Penguin Random House and Casa del Libro for what Open Library does not have; they then learn those
  books' ISBNs.
- **Missing genres.** For your books without a genre, asked of Open Library when you start it: by the
  book's Open Library ID, else by ISBN, one request a second at most. You see the suggestions first,
  and only the books you leave ticked get them.
- **Languages.** English and 35 more, with Openreads' translations; the app follows the browser
  until you choose one. What a language lacks is shown in English. Bookshelf's own texts are
  translated into Italian, German, French and Spanish; the last three have not been read by a native
  speaker yet. Arabic and Hebrew are laid out right to left. Languages with
  almost no translation in Openreads are not offered. After adding an Openreads text, run
  `node scripts/languages.mjs` (it needs `../openreads`).
- **Welcome.** Someone with an empty library is offered a restore or an import first, once.
- **Installed app.** Icons for home screens (drawn from `public/icon.svg` by `node scripts/icons.mjs`), and
  shortcuts to add a book, search, Discover and statistics where the system has them. On Android, "Share" in
  another app opens the search with the ISBN or the title that was shared, or, with a picture, asks which
  book it is the cover of. The service worker takes the picture and keeps it on the device
  (`src/service-worker/share-target.js`); it is deleted once used, or at the first start an hour later.
  Known limit: if the browser has no service worker of Bookshelf, or still an older one, the picture is
  sent to the host, which has only static files and cannot use it. The app then opens on its search,
  and an older version cannot say that the picture is lost: open Bookshelf again and share once more.
- **Diagnostics.** Facts about the app, the browser's storage and the library, a check of the
  database, and a report to copy. It has counts only, never titles or other content.
- **Licences.** The list of third-party licences is written when the app is built, and the build
  fails if a text is missing.

## Based on Openreads

Bookshelf is a web port of [Openreads](https://github.com/mateusz-bak/openreads) by Mateusz Bąk and contributors, version 2.13.0, licensed GPL-2.0. Bookshelf is also licensed GPL-2.0.

## Development

- `npm run dev` — start the Vite development server
- `npm run build` — type-check and build the production app
- `npm run preview` — preview the production build
- `npm run lint` — lint the project
- `npm run typecheck` — run TypeScript checks
- `npm test` — run unit tests
- `npm run test:watch` — run unit tests in watch mode
- `npm run e2e` — run Playwright tests in Chromium, WebKit, and Firefox
- `npm run e2e:live` — run tests tagged `@live`
- `npm run format` — format source files with Prettier

## License

GNU General Public License v2. See `LICENSE`.
