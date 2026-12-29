/**
 * For a button that must wait for a job: a `disabled` button drops the keyboard focus, so it only
 * says so (`aria-disabled`) and ignores clicks.
 */
export const waitingSx = {
  '&[aria-disabled="true"]': { opacity: 0.5, cursor: 'default' },
} as const;

/** Buttons in a row that wraps. */
export const rowSx = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 1,
  alignItems: 'center',
  mt: 2,
} as const;

/** The theme's focus tint alone is faint, so keyboard focus also gets an outline. */
export const focusSx = {
  '&.Mui-focusVisible': {
    outline: '2px solid',
    outlineColor: 'primary.main',
    outlineOffset: -2,
  },
} as const;

/** A button of the account page. */
export const buttonSx = [waitingSx, focusSx, { '&.Mui-focusVisible': { outlineOffset: 2 } }];
