# P4-9 performance and production checks

## Production bundle

The P4-3 original entry measured 324.17 kB gzip. The first P4-9 build reached 335.45 kB (+11.28), exceeding the 10 kB growth limit. React Router now imports the summary screen on demand. The production build uses Vite 8.4.4 with dev tools disabled. The comparison uses Vite’s reported decimal gzip sizes throughout.

| JavaScript                | gzip kB | Limit in gzip kB |
| ------------------------- | ------: | ---------------: |
| Initial app               |  330.80 |           334.17 |
| Growth from P4-3 baseline |    6.63 |               10 |
| Lazy monthly charts       |  106.86 |                  |
| Lazy summary and export   |    5.81 |                  |
| Combined lazy statistics  |  112.67 |              150 |

The manifest lists both features as dynamic imports. The service worker precaches their JavaScript and chart CSS. The budget and production hook checks passed. Reproduce from the repository root with dev tools disabled.

```sh
set -o pipefail
npx vite build --manifest | node scripts/check-statistics-budget.mjs
npm run check:prod
```

## Workload and local results

Seed 4909 generates 2,000 books, 4,996 reading entries and 643 eligible finishes across ten years. All four formats contribute after status and deletion filtering. Vitest verifies monthly format sums and exercises ten year changes and All in the mounted dashboard with one initial aggregation and no subsequent SQL reads or recomputation.

A separate SQLite case holds old book replies while six edits, two challenge writes, guarded blurhash backfill and a cover event run. After restoring 2,000 replacement books and changing the goal, the committed snapshot matches a fresh repository computation with 642,000 pages and an 88-book target. Late replies leave this result intact.

A local diagnostic ran the minified Vite benchmark entry in Node 26.15.0 on an AMD Ryzen 7 7700 with 16 logical CPUs. Pure compute took 2.691 ms cold. After five warmups, 30 samples had median 0.836 ms, p95 1.248 ms and maximum 1.562 ms.

## Browser results from the orchestrator’s third run

The supplied Playwright logs are `plans/codex/out/P4-9-e2e3.txt` (Chromium and Firefox, eight workers) and `plans/codex/out/P4-9-e2e3-webkit.txt` (WebKit, seven workers). Chromium and Firefox recorded 255 passes, one failure and four skips. WebKit recorded 60 passes and four skips. The four timing cases run only on Chromium.

### Chromium performance passed

Chromium 160.0.8195.19 ran on Linux 7.3.8-arch1-1 x64 with an AMD Ryzen 7 7700 and 16 logical CPUs. The production benchmark in `statistics-gates.spec.ts` measured only the aggregation call on the seed 4909 workload. The unthrottled cold call took **3.3 ms**. After five warmups, 30 measured calls had a **0.7 ms median, 1.5 ms p95 and 1.9 ms maximum**. The limits are 50 ms p95 and 100 ms per call. Five separate 4× CPU-throttled calls took 0.6–6.1 ms each, below the 50 ms threshold.

The optimized dashboard build with fixture hooks used 2,000 dated books across ten years. At 4× CPU throttling, all six updates reached a paint boundary within the 200 ms limit. Times start at keyboard dispatch or challenge notification and include the frame after the changed value appeared in the DOM.

| Viewport | Year selection | Challenge event |
| -------- | -------------: | --------------: |
| 360×740  |       162.4 ms |         74.2 ms |
| 390×844  |       188.7 ms |         83.5 ms |
| 1440×900 |       174.8 ms |         83.7 ms |

### Poster checks passed in all three browsers

All five cases per browser in `performance-production.spec.ts` passed. The cold covers-only summary selected 52 of 2,000 readings, preserving 2,000 books and 200,000 pages through download. Checks covered per-ID reads and decodes, four concurrent jobs, at most 52 retained resources, keyboard use during decoding, preview and PNG tile order, corrupt first-tile fallback and cancellation on restore.

### Production offline journey

Chromium and WebKit passed the complete production journey in round three, including the first offline Statistics visit, lazy charts and summary, summary reload and PNG download. Firefox passed the author field, service-worker readiness, precache and controller checks. Both attempts then failed with `NS_ERROR_OFFLINE` on the first direct navigation to `/statistics?year=2026`.

Playwright 1.66.0 sends `Browser.setOnlineOverride` for Firefox. The bundled Firefox 162.0 (revision 1586) applies this to the browsing context as `forceOffline` through Juggler’s `BrowserHandler.js` and `TargetRegistry.js`. The round-three failure occurred immediately after enabling that override. The logs do not establish whether the worker received the navigation.

The changed Firefox harness serves the same production build through a private loopback origin. After installation it closes the listener and all connections. An uncached request must succeed before disconnection and fail afterwards. The page and service worker then have no reachable application server, even for requests outside Playwright routing. This checks offline delivery without changing Firefox’s connectivity flag. The direct Statistics visit, both charts, lazy summary, controlled reload and PNG download must all succeed with the origin still down. Chromium and WebKit continue to use Playwright offline mode.

After the full Firefox journey passes, a diagnostic repeats the same Statistics navigation with the origin still down and `forceOffline` enabled. The attachment `firefox-offline-control.txt` records whether the override reproduces `NS_ERROR_OFFLINE`. A failure in the required journey stops the test before this comparison.

Firefox acceptance awaits an orchestrator run of `npx playwright test e2e/phase-4/statistics-gates.spec.ts --project=firefox --grep "installed service worker"`. The Phase 4 WebKit image is `mcr.microsoft.com/playwright:v1.66.0-noble`.
