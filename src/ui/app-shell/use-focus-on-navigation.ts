// Where the keyboard focus goes after a change of page (P6-8). The element that was used goes away
// with its page, and the browser then leaves the focus on nothing: the next Tab starts from the top
// of the window, and a screen reader may not say that anything happened. No Dart counterpart:
// Flutter's navigator does this by itself.
//
// - A screen that places the focus itself (a form's first field, the book that was open in a list,
//   the first search result) is left alone, also when it does so later.
// - Back returns to the link or button that was used on that page, when it is there again.
// - Otherwise the page's title gets the focus.
// - An element that stays, such as an entry of the navigation rail, keeps it.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { NavigationType, useLocation, useNavigationType } from 'react-router';
import { t } from '../../core/i18n/en';

/** Screens that load first show a passing title: it is followed for this long. */
const FOLLOW_MS = 5000;
/** After Back, how long the page has to show what was used before its title is taken. */
const RETURN_MS = 400;

/** Finds the element again when its page is drawn anew. */
const selectorOf = (target: EventTarget | null): string | null => {
  const el = target instanceof Element ? target.closest('a[href], button[id], input[id]') : null;
  // React's own ids (`_r_1_`) change with every drawing of the page.
  if (el?.id && !el.id.includes('_r_')) return `#${CSS.escape(el.id)}`;
  const href = el?.getAttribute('href');
  return href ? `a[href="${CSS.escape(href)}"]` : null;
};

export function useFocusOnNavigation(main: RefObject<HTMLElement | null>): void {
  const { pathname, key } = useLocation();
  const type = useNavigationType();
  const used = useRef(new Map<string, string>());
  const shown = useRef<string | null>(null);

  // What is used on each visit of a page. (Safari does not focus a clicked link.)
  useEffect(() => {
    const el = main.current;
    if (!el) return undefined;
    const note = (e: Event) => {
      const selector = selectorOf(e.target);
      if (selector) used.current.set(key, selector);
    };
    el.addEventListener('focusin', note);
    el.addEventListener('click', note, true);
    return () => {
      el.removeEventListener('focusin', note);
      el.removeEventListener('click', note, true);
    };
  }, [main, key]);

  // A new page starts at its top; Back leaves the place to the page and the browser.
  const scrolled = useRef(pathname);
  useLayoutEffect(() => {
    if (scrolled.current === pathname) return;
    scrolled.current = pathname;
    if (type === NavigationType.Push) window.scrollTo?.(0, 0);
  }, [pathname, type]);

  useEffect(() => {
    const first = shown.current === null;
    if (shown.current === pathname) return undefined;
    shown.current = pathname;
    const startedAt = performance.now();
    const back = type === NavigationType.Pop ? used.current.get(key) : undefined;

    const place = () => {
      const title = main.current?.querySelector<HTMLElement>('h1');
      if (title) {
        const app = t('bookshelf_app_name');
        const name = title.textContent.trim();
        document.title = name === '' || name === app ? app : `${name} – ${app}`;
      }
      // On the first page the browser's own order is right.
      if (first || (document.activeElement ?? document.body) !== document.body) return;
      const opener = back === undefined ? null : main.current?.querySelector<HTMLElement>(back);
      if (opener) opener.focus();
      else if (title && (back === undefined || performance.now() - startedAt >= RETURN_MS)) {
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
      }
    };
    // The page draws in steps: its code, then its data.
    const observer = new MutationObserver(place);
    if (main.current)
      observer.observe(main.current, { childList: true, subtree: true, characterData: true });
    const later = back === undefined ? undefined : setTimeout(place, RETURN_MS);
    const stop = () => {
      observer.disconnect();
      clearTimeout(later);
      clearTimeout(end);
      window.removeEventListener('pointerdown', stop, true);
      window.removeEventListener('keydown', stop, true);
    };
    const end = setTimeout(stop, FOLLOW_MS);
    // From here on the focus is the user's.
    window.addEventListener('pointerdown', stop, true);
    window.addEventListener('keydown', stop, true);
    place();
    return stop;
    // `key` and `type` belong to the change of `pathname`.
  }, [main, pathname]);
}
