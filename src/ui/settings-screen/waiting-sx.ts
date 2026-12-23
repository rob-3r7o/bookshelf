/**
 * For a button that must wait for a job: a `disabled` button drops the keyboard focus, so it only
 * says so (`aria-disabled`) and ignores clicks.
 */
export const waitingSx = {
  '&[aria-disabled="true"]': { opacity: 0.5, cursor: 'default' },
} as const;
