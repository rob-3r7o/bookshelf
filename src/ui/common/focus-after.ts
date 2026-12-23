import type { MouseEvent } from 'react';

/**
 * A button that goes away (or is disabled) when it is used leaves a keyboard user nowhere: the
 * focus then goes to what the button belongs to. Not after a tap or a click, where it would only
 * bring up the phone's keyboard; those have a click count.
 */
export function focusAfter(event: MouseEvent, target: HTMLElement | null | undefined): void {
  if (event.detail === 0) target?.focus();
}

/** The field a button inside it belongs to. */
export const fieldOf = (button: Element): HTMLElement | null | undefined =>
  button.closest('.MuiFormControl-root')?.querySelector<HTMLElement>('input, textarea');
