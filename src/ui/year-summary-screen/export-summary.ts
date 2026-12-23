import { isRtl } from '../../core/i18n/languages';
import type { SummaryOptions, YearSummarySelection } from '../../logic/statistics/year-summary';
import type { YearlyChallenge } from '../../model/yearly-challenge';
import { SUMMARY_LAYOUT as layout, summaryTileLayout } from './summary-layout';
import {
  baseline,
  posterFont,
  posterHeader,
  posterMeasure,
  setCanvasLanguage,
  tileTitleLines,
  type PosterLanguage,
} from './summary-text';
import type { SummaryImages } from './use-summary-covers';

export const summaryFilename = (year: number) => `bookshelf_${year}.png`;

export interface SummaryRenderInput {
  year: number;
  selection: YearSummarySelection;
  options: SummaryOptions;
  goal: YearlyChallenge | null;
  images: SummaryImages;
  language: PosterLanguage;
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
  const { language } = input;
  const rtl = isRtl(language.tag);
  setCanvasLanguage(context, language.tag);
  const measure = posterMeasure(language.tag);
  context.fillStyle = dark ? '#ffffff' : '#171717';
  context.textAlign = rtl ? 'right' : 'left';
  context.textBaseline = 'alphabetic';
  const { finishedBooks, finishedPages } = input.selection.period.metrics;
  const header = posterHeader(
    {
      year: input.year,
      finishedBooks,
      finishedPages,
      booksTarget: input.options.booksGoal ? (input.goal?.books ?? null) : null,
      pagesTarget: input.options.pagesGoal ? (input.goal?.pages ?? null) : null,
    },
    language,
    measure,
  );
  for (const block of header) {
    context.font = posterFont(block.size, block.bold);
    block.lines.forEach((line, i) => {
      context.fillText(
        line,
        rtl ? layout.width - layout.margin : layout.margin,
        baseline(context, block.top + i * block.size * layout.lineHeight, block.size),
      );
    });
  }
  const grid = summaryTileLayout(input.selection.tiles.length);
  const gridWidth = grid.columns * grid.width + Math.max(0, grid.columns - 1) * layout.gap;
  const gridHeight = grid.rows * grid.height + Math.max(0, grid.rows - 1) * layout.gap;
  const top = layout.margin + layout.header;
  const space = layout.height - 2 * layout.margin - layout.header - layout.footer;
  const x0 = (layout.width - gridWidth) / 2;
  const y0 = top + (space - gridHeight) / 2;
  input.selection.tiles.forEach((item, index) => {
    const column = index % grid.columns;
    // Right to left, the tiles start from the right, as Dart's `Wrap` does.
    const x = x0 + (rtl ? grid.columns - 1 - column : column) * (grid.width + layout.gap);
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
      context.font = posterFont(layout.tileSize);
      context.textAlign = 'center';
      context.textBaseline = 'alphabetic';
      const lines = tileTitleLines(item.title, grid.width, language.tag, measure);
      const spacing = layout.tileSize * layout.lineHeight;
      const first = y + (grid.height - lines.length * spacing) / 2;
      lines.forEach((line, i) => {
        context.fillText(
          line,
          x + grid.width / 2,
          baseline(context, first + i * spacing, layout.tileSize),
        );
      });
    }
    context.restore();
  });
  context.fillStyle = dark ? '#ffffff' : '#171717';
  context.textAlign = rtl ? 'left' : 'right';
  context.textBaseline = 'alphabetic';
  context.font = posterFont(layout.footerSize, true);
  context.fillText(
    language.texts.t('bookshelf_summary_brand'),
    rtl ? layout.margin : layout.width - layout.margin,
    baseline(
      context,
      layout.height - layout.margin - layout.footerSize * layout.lineHeight,
      layout.footerSize,
    ),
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
