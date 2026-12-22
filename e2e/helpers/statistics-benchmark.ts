// Standalone Vite production entry for Chromium. Fixture construction and result
// validation sit outside the measured interval. No app hooks ship with this entry.
import { computeStatistics } from '../../src/logic/statistics/compute-statistics';
import { mixedLibrary } from '../../tests/helpers/statistics-workload';

const books = mixedLibrary();
export function sample() {
  const start = performance.now();
  const result = computeStatistics(books);
  const duration = performance.now() - start;
  return {
    duration,
    years: result.years.length,
    books: books.length,
    readings: books.reduce((n, b) => n + b.readings.length, 0),
    occurrences: [...result.occurrencesByYear.values()].reduce((n, rows) => n + rows.length, 0),
  };
}
