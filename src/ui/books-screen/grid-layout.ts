// Column count and row height of the grid displays (plans/phase-2.md decision 6): `gridSize` is
// the number of columns at phone width; wider screens fill the row with cards of a minimum width.
import { DisplayType } from '../../core/constants/enums/display-type';
import type { Layout } from '../app-shell/use-layout';

export const GRID_GAP = 8;
/** Narrowest card on tablets and desktops. */
export const GRID_MIN_CARD_WIDTH = 150;

export function gridColumns(width: number, layout: Layout, gridSize: number): number {
  if (layout === 'phone') return gridSize;
  const fit = Math.floor((width + GRID_GAP) / (GRID_MIN_CARD_WIDTH + GRID_GAP));
  return Math.max(gridSize, fit);
}

/** Card height / width: 1.5 (Dart `1 / 1.5`), 1.7 for the detailed grid with the title below. */
export function gridAspect(display: { type: DisplayType; showTitleOverCover: boolean }): number {
  return display.type === DisplayType.detailedGrid && !display.showTitleOverCover ? 1.7 : 1.5;
}

/** Height of one grid row (cards plus the gap below). */
export function gridRowHeight(
  width: number,
  columns: number,
  display: { type: DisplayType; showTitleOverCover: boolean },
): number {
  const cardWidth = (width - GRID_GAP * (columns - 1)) / columns;
  return Math.round(cardWidth * gridAspect(display)) + GRID_GAP;
}
