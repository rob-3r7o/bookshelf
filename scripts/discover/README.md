# The data of Discover

The Discover pages of the app load a few data files from <https://data.bookshelf-1ep.pages.dev>.
These scripts make them, every morning, on GitHub
([`discover-data.yml`](../../.github/workflows/discover-data.yml)). The files are not in this
repository. Their formats, and the parsers that the app and these scripts share, are in
[`src/model/discover`](../../src/model/discover).

| File                       | What it is                                                                             | Source                                                                        |
| -------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `v1/charts/<country>.json` | The charts of a country, by genre in the larger ones, and what climbs                  | [Apple Books](https://www.apple.com/apple-books/), the public feeds of iTunes |
| `v1/charts/world.json`     | One chart made from those of all countries, each counting the same (`world.ts`)        | the above                                                                     |
| `v1/books.json`            | The books the app knows, and what their readers like too: [CATALOGUE.md](CATALOGUE.md) | goodbooks-10k, Open Library, Wikidata                                         |
| `v1/trending.json`         | What readers look at most this week                                                    | [Open Library](https://openlibrary.org/trending)                              |
| `state/history.json`       | The chart of all books of the last 21 days, only for the job                           | The runs before                                                               |
| `state/catalogue.json`     | What the catalogue has learned, only for the job                                       | The runs before                                                               |
| `state/files.json`         | All files with their SHA-256, only for the job                                         |                                                                               |

## The steps

`node scripts/discover/job.ts <step> <folder>`

1. `state` fills the empty folder with what the site has now. The site is the only place where the
   history is, so anything wrong with it ends the job. When the site has nothing
   at all, only a run by hand makes it anew.
2. The catalogue is made here, once a month, by a script of its own: `catalogue.ts`, see
   [CATALOGUE.md](CATALOGUE.md). To have a new one at once, start the workflow by hand and choose "now".
3. `charts` fetches the charts and the trending list, about 400 requests in three minutes. A country
   that fails keeps its last file; with fewer than 30 countries the job ends.
4. `check` reads every file with the app's parsers, then adds the pages in `pages/` and the list of
   the files. After this the folder may be published.
5. `live` waits until the site serves exactly the files of the folder.

When something can be published but needs somebody to look at it, such as a country without a new chart
for a week, the run publishes it and ends as failed. The summary of the run says why.

## On your own computer

The Node that the app needs is enough, without its packages. This does the steps `state`, `charts`
and `check` and publishes nothing:

```sh
node scripts/discover/job.ts all /tmp/site
```

The folder must be empty or not there yet. The tests are in `tests/scripts/discover` and need no
network.

## Good to know

- Days are those of UTC. A second run on the same day replaces the first.
- `climbing` compares with the chart of a week ago, or of the nearest day to it in the last two weeks:
  in the first week that is the oldest day, and on the second day yesterday. `known` says how many days
  ago it was. Of that day and the two next to it, the best place of a book counts: in small countries
  more than half of the chart may change overnight, and a book that was missing on one day is not new.
  As long as `known` is 3 or less, the day after it does not count: it would hide what climbed since.
- `climbing` has the books on place 60 or better that are at least 5 places up, ordered by the quotient
  of the two places: from 10 to 5 counts as much as from 60 to 30. A book that was not in the chart
  counts as one place below the last. At most 40 books.
- `pages/_headers` lets the app read the ETag of the files. It asks for that of `v1/books.json` first,
  and loads the file only when it has changed. So a catalogue that has not changed must go out with
  the same bytes every day: `state` copies it, and no step may write it out again.
- Erotica is left out everywhere, and so are fakes, whose titles have letters struck through.
- `apple-genres.ts` has the table from Apple's genres to ours. When Apple adds one, the summary of the
  run names it.
- For a change that older versions of the app cannot read, make a folder `v2/` and keep `v1/`.
