// For a button that another screen sent the user to (the welcome screen's choices).

/** Focuses the button and brings it to the middle of the screen, with a visible focus ring. */
export function focusOnArrival(button: HTMLElement | null | undefined) {
  button?.scrollIntoView?.({ block: 'center' });
  button?.focus({ preventScroll: true, focusVisible: true });
}
