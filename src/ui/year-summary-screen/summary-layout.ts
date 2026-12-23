/** Shared poster geometry; Canvas export in P4-7 consumes these logical coordinates. */
export const SUMMARY_LAYOUT = Object.freeze({
  width: 360,
  height: 640,
  margin: 20,
  gap: 4,
  header: 136,
  footer: 32,
  // Header texts shrink from their size to their minimum, then wrap (summary-text.ts).
  titleSize: 22,
  titleMinSize: 16,
  yearSize: 18,
  yearGap: 8,
  metricSize: 13,
  metricMinSize: 10,
  headerLines: 2,
  // Room kept free on a line: the preview's scaled text is not exactly as wide as measured.
  lineSlack: 4,
  tileSize: 9,
  tileRadius: 3,
  tileBackground: 'rgba(128,128,128,.25)',
  tilePadding: 2,
  tileLines: 4,
  lineHeight: 1.35,
  font: 'sans-serif',
  footerSize: 13,
  maxTiles: 52,
  ratio: 2 / 3,
});

export function summaryTileLayout(
  count: number,
  availableWidth = SUMMARY_LAYOUT.width - 2 * SUMMARY_LAYOUT.margin,
  availableHeight = SUMMARY_LAYOUT.height -
    2 * SUMMARY_LAYOUT.margin -
    SUMMARY_LAYOUT.header -
    SUMMARY_LAYOUT.footer,
) {
  if (count <= 0) return { columns: 0, rows: 0, width: 0, height: 0 };
  let best = { columns: 1, rows: count, width: 0, height: 0 };
  for (let columns = 1; columns <= count; columns++) {
    const rows = Math.ceil(count / columns);
    const width = Math.floor(
      Math.min(
        (availableWidth - SUMMARY_LAYOUT.gap * (columns - 1)) / columns,
        ((availableHeight - SUMMARY_LAYOUT.gap * (rows - 1)) / rows) * SUMMARY_LAYOUT.ratio,
      ),
    );
    if (width > best.width) best = { columns, rows, width, height: width / SUMMARY_LAYOUT.ratio };
  }
  return best;
}
