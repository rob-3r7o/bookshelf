import { t } from '../../core/i18n/en';
import type { SummaryOptions, YearSummarySelection } from '../../logic/statistics/year-summary';
import type { YearlyChallenge } from '../../model/yearly-challenge';
import { SUMMARY_LAYOUT as layout, summaryTileLayout } from './summary-layout';
import type { SummaryImages } from './use-summary-covers';

export const summaryFilename = (year: number) => `bookshelf_${year}.png`;

export interface SummaryRenderInput {
  year: number;
  selection: YearSummarySelection;
  options: SummaryOptions;
  goal: YearlyChallenge | null;
  images: SummaryImages;
}

// Mirror the preview's word wrapping, overflow-wrap:anywhere and line clamp.
// Measure only the visible prefix, even for an imported title with no spaces.
function titleLines(title: string, width: number, context: CanvasRenderingContext2D) {
  const fits = (value: string) => context.measureText(value).width <= width;
  const lines: string[] = [];
  let line = '';
  for (const char of title.trim().replace(/\s+/gu, ' ')) {
    if (fits(line + char)) {
      line += char;
      continue;
    }
    const split = char === ' ' ? line.length : line.lastIndexOf(' ');
    if (lines.length === layout.tileLines - 1) {
      const letters = Array.from(line.trimEnd());
      while (letters.length && !fits(letters.join('') + '…')) letters.pop();
      lines.push(letters.join('').trimEnd() + '…');
      return lines;
    }
    lines.push(split > 0 ? line.slice(0, split) : line);
    line = (split > 0 ? line.slice(split + 1) + char : char).trimStart();
  }
  if (line) lines.push(line);
  return lines;
}

/** Draws in the same 360×640 coordinate system used by the DOM preview. */
export async function exportSummary(
  input: SummaryRenderInput,
  signal?: AbortSignal,
): Promise<Blob> {
  await document.fonts?.ready;
  signal?.throwIfAborted();
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas unavailable');
  context.scale(3, 3);
  const dark = input.options.theme === 'dark';
  const gradient = context.createLinearGradient(0, 0, layout.width, layout.height);
  gradient.addColorStop(0, dark ? '#173b59' : '#ffffff');
  gradient.addColorStop(1, dark ? '#121526' : '#e6e9ef');
  context.fillStyle = gradient;
  context.fillRect(0, 0, layout.width, layout.height);
  context.fillStyle = dark ? '#ffffff' : '#171717';
  context.textBaseline = 'top';
  context.font = `700 ${layout.titleSize}px ${layout.font}`;
  context.fillText(t('my_year_in_books'), layout.margin, layout.margin, 320);
  context.font = `${layout.yearSize}px ${layout.font}`;
  context.fillText(String(input.year), layout.margin, layout.margin + 30);
  const { finishedBooks, finishedPages } = input.selection.period.metrics;
  context.font = `${layout.metricSize}px ${layout.font}`;
  const metric = (label: string, actual: number, target: number | null) =>
    `${label}: ${actual}${target !== null && target > 0 ? ` / ${target}${actual >= target ? ' 🏆' : ''}` : ''}`;
  context.fillText(
    metric(
      t('finished_books'),
      finishedBooks,
      input.options.booksGoal ? (input.goal?.books ?? null) : null,
    ),
    layout.margin,
    layout.margin + 65,
    320,
  );
  context.fillText(
    metric(
      t('finished_pages'),
      finishedPages,
      input.options.pagesGoal ? (input.goal?.pages ?? null) : null,
    ),
    layout.margin,
    layout.margin + 85,
    320,
  );
  const grid = summaryTileLayout(input.selection.tiles.length);
  const gridWidth = grid.columns * grid.width + Math.max(0, grid.columns - 1) * layout.gap;
  const gridHeight = grid.rows * grid.height + Math.max(0, grid.rows - 1) * layout.gap;
  const top = layout.margin + layout.header;
  const space = layout.height - 2 * layout.margin - layout.header - layout.footer;
  const x0 = (layout.width - gridWidth) / 2;
  const y0 = top + (space - gridHeight) / 2;
  input.selection.tiles.forEach((item, index) => {
    const x = x0 + (index % grid.columns) * (grid.width + layout.gap);
    const y = y0 + Math.floor(index / grid.columns) * (grid.height + layout.gap);
    context.save();
    context.beginPath();
    context.roundRect(x, y, grid.width, grid.height, layout.tileRadius);
    context.clip();
    context.fillStyle = layout.tileBackground;
    context.fillRect(x, y, grid.width, grid.height);
    const image = input.images.get(item.bookId);
    if (image && image.naturalWidth && image.naturalHeight) {
      const ratio = Math.max(grid.width / image.naturalWidth, grid.height / image.naturalHeight);
      const w = image.naturalWidth * ratio;
      const h = image.naturalHeight * ratio;
      context.drawImage(image, x + (grid.width - w) / 2, y + (grid.height - h) / 2, w, h);
    } else {
      context.fillStyle = dark ? '#ffffff' : '#171717';
      context.font = `${layout.tileSize}px ${layout.font}`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      const lines = titleLines(item.title, grid.width - 2 * layout.tilePadding, context);
      const spacing = layout.tileSize * layout.lineHeight;
      lines.forEach((line, i) => {
        context.fillText(
          line,
          x + grid.width / 2,
          y + grid.height / 2 + (i - (lines.length - 1) / 2) * spacing,
        );
      });
    }
    context.restore();
  });
  context.fillStyle = dark ? '#ffffff' : '#171717';
  context.textAlign = 'right';
  context.font = `700 ${layout.footerSize}px ${layout.font}`;
  context.fillText(
    t('bookshelf_summary_brand'),
    layout.width - layout.margin,
    layout.height - layout.margin - 18,
  );
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob || blob.type !== 'image/png') throw new Error('PNG encoding failed');
  return blob;
}

export function canShareSummary(blob: Blob, year: number): boolean {
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function')
    return false;
  try {
    return navigator.canShare({
      files: [new File([blob], summaryFilename(year), { type: 'image/png' })],
    });
  } catch {
    return false;
  }
}
