# Bookshelf

A web app to keep track of the books you read. Works offline and can be installed as a PWA.

Early development.

## Phase 3

Search Open Library by text, title, author or ISBN, then choose an edition to prefill a new-book
form. Open Library search, edition details and ISBN cover lookup require an internet connection;
manual book entry and the rest of the library work offline. The barcode scanner can look up an ISBN
or let you add it manually. Cover options include loading an image from your device, cropping and
rotating it, editing the current cover, or loading a cover from Open Library by ISBN. Books with
covers but no blurhash are backfilled in the background. The logic to download covers for books
with an ISBN and no cover is implemented; its Settings entry is planned for Phase 5. Online image
search through DuckDuckGo is not available because DuckDuckGo blocks automated requests.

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

## Deploy

Preview: [https://bookshelf-1ep.pages.dev](https://bookshelf-1ep.pages.dev). GitHub Actions deploys from `main` with dev tools enabled.

## License

GNU General Public License v2. See `LICENSE`.
