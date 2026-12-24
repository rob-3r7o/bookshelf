/**
 * For the end of a selection, when the button or the dialog that had the focus is gone: a keyboard
 * user goes on in the list, on the book they were on or else on the first one on the screen, or on
 * the list's tab when it is empty. The page does not scroll.
 */
export function focusList(tabId: string): void {
  const below = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
  const onScreen = [...document.querySelectorAll<HTMLElement>('[data-book-link]')].filter(
    (link) => {
      const { top } = link.getBoundingClientRect();
      return top >= below && top < window.innerHeight;
    },
  );
  const book = onScreen.find((link) => link.tabIndex === 0) ?? onScreen[0];
  (book ?? document.getElementById(tabId))?.focus({ preventScroll: true });
}
