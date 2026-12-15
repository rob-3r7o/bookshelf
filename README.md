# Bookshelf

A web app to keep track of the books you read. Works offline and can be installed as a PWA.

Early development.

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
