// What the pages of Discover share: the space at their sides, which the rows of books run across, and
// their greatest width. No Dart counterpart.
/** The filters stand beside the page on a wide screen. */
export const SIDE_PANEL_WIDTH = 380;

export const pageSx = {
  '--edge': { xs: '16px', sm: '24px' },
  transition: 'padding-inline-end 150ms',
  '& > .content': { maxWidth: 1760, mx: 'auto' },
} as const;
