// Whether a yearly goal is on schedule (P6-6). No Dart counterpart.

/**
 * How far `actual` is ahead of (positive) or behind (negative) an even pace towards `target`, in
 * whole books or pages; less than one is on schedule (0). Today does not count yet, so nobody is
 * behind in the morning for a day that has just begun.
 */
export function goalPace(actual: number, target: number, today: Date): number {
  const year = today.getFullYear();
  // In UTC every day has the same length.
  const start = Date.UTC(year, 0, 1);
  const past = Date.UTC(year, today.getMonth(), today.getDate()) - start;
  const expected = (target * past) / (Date.UTC(year + 1, 0, 1) - start);
  return Math.trunc(actual - expected) || 0;
}
