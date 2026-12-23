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

/** How to find an element again when its page is drawn anew. */
interface Used {
  selector: string;
  /** Among those that match: two cards can link to the same book. */
  index: number;
}

function usedOf(target: EventTarget | null, page: HTMLElement): Used | null {
  const el = target instanceof Element ? target.closest('a[href], button[id], input[id]') : null;
  if (!el) return null;
  const href = el.getAttribute('href');
  // React's own ids (`_r_1_`) change with every drawing of the page.
  const selector =
    el.id && !el.id.includes('_r_')
      ? `#${CSS.escape(el.id)}`
      : href
        ? `a[href="${CSS.escape(href)}"]`
        : null;
  return selector === null
    ? null
    : { selector, index: [...page.querySelectorAll(selector)].indexOf(el) };
}

export function useFocusOnNavigation(main: RefObject<HTMLElement | null>): void {
  const { pathname, key } = useLocation();
  const type = useNavigationType();
  const used = useRef(new Map<string, Used>());
  const shown = useRef<string | null>(null);

  // What is used on each visit of a page. (Safari does not focus a clicked link.)
  useEffect(() => {
    const el = main.current;
    if (!el) return undefined;
    const note = (e: Event) => {
      const found = usedOf(e.target, el);
      if (found) used.current.set(key, found);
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
    if (type !== NavigationType.Pop) window.scrollTo?.(0, 0);
  }, [pathname, type]);

  // The name of the tab and of the history entry: the title, whenever it changes.
  useEffect(() => {
    const el = main.current;
    if (!el) return undefined;
    const name = () => {
      const app = t('bookshelf_app_name');
      const title = el.querySelector('h1')?.textContent.trim() ?? '';
      const next = title === '' || title === app ? app : `${title} – ${app}`;
      if (document.title !== next) document.title = next;
    };
    name();
    const observer = new MutationObserver(name);
    observer.observe(el, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [main]);

  useEffect(() => {
    const first = shown.current === null;
    if (shown.current === pathname) return undefined;
    shown.current = pathname;
    if (first) return undefined; // the browser's own order is right on the first page
    const startedAt = performance.now();
    const back = type === NavigationType.Pop ? used.current.get(key) : undefined;

    const place = () => {
      if ((document.activeElement ?? document.body) !== document.body) return;
      const title = main.current?.querySelector<HTMLElement>('h1');
      const opener = back && main.current?.querySelectorAll<HTMLElement>(back.selector)[back.index];
      if (opener) opener.focus();
      else if (title && (back === undefined || performance.now() - startedAt >= RETURN_MS)) {
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
      }
    };
    // The page draws in steps: its code, then its data.
    const observer = new MutationObserver(place);
    if (main.current) observer.observe(main.current, { childList: true, subtree: true });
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
