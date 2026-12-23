/** Long titles (German, Greek) take a second line in the bar, which keeps its height. */
export const barTitleSx = {
  display: '-webkit-box',
  WebkitLineClamp: 2,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
  overflowWrap: 'anywhere',
  lineHeight: 1.3,
  // Room for the border of a tag's pill (similar books).
  py: '4px',
} as const;
