// What does not fit on a screen: a page that scrolls sideways, and controls, headings and labels
// whose text is cut off or which lie over one another.
import { expect, type Page } from '@playwright/test';
import { DESKTOP_MIN_WIDTH, TABLET_MIN_WIDTH } from '../../src/ui/app-shell/use-layout';

/**
 * After a change of size the navigation of before stands there until the browser is about to draw
 * the next frame. No reader sees that, but a test can look in between.
 */
const navigationFits = (page: Page) =>
  expect
    .poll(
      () =>
        page.evaluate(
          ([tablet, desktop]) => {
            const right =
              innerWidth < tablet ? 'nav-bottom' : innerWidth < desktop ? 'nav-rail' : 'nav-drawer';
            return ['nav-bottom', 'nav-rail', 'nav-drawer'].filter(
              (id) => id !== right && document.querySelector(`[data-testid=${id}]`),
            );
          },
          [TABLET_MIN_WIDTH, DESKTOP_MIN_WIDTH] as const,
        ),
      { message: 'navigation for another width' },
    )
    .toEqual([]);

export async function layoutProblems(page: Page): Promise<string[]> {
  await navigationFits(page);
  return page.evaluate(() => {
    const problems: string[] = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > doc.clientWidth) {
      problems.push(`page scrolls sideways by ${doc.scrollWidth - doc.clientWidth}px`);
    }
    // With a dialog or a menu open, only it is on top: what is behind it is not looked at.
    const overlays = [...document.querySelectorAll('[role=dialog], [role=menu]')];
    const roots: Element[] = overlays.length > 0 ? overlays : [document.body];
    const selector = [
      'button',
      'a[href].MuiButtonBase-root',
      '[role=button]',
      '[role=tab]',
      '[role=radio]',
      '[role=menuitem]',
      '.MuiChip-root',
      '.MuiFormLabel-root',
      '.MuiFormControlLabel-root',
      'h1',
      'h2',
      'h3',
      'nav a',
      'dt',
      'th',
      // The names beside the buttons of the selection's speed dial.
      '.MuiSpeedDialAction-staticTooltipLabel',
    ].join(',');
    const seen = (el: Element) => {
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none') return false;
      for (let a: Element | null = el; a; a = a.parentElement) {
        if (getComputedStyle(a).opacity === '0') return false;
        if (a.getAttribute('aria-hidden') === 'true' && !a.matches('[role=dialog]')) return false;
      }
      const box = el.getBoundingClientRect();
      return box.width > 1 && box.height > 1;
    };
    const controls = [
      ...new Set(roots.flatMap((root) => [...root.querySelectorAll<HTMLElement>(selector)])),
    ].filter(seen);
    const name = (el: Element) =>
      `${el.tagName.toLowerCase()} "${el.textContent?.trim().slice(0, 50)}"`;

    for (const control of controls) {
      const walker = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent?.trim();
        const parent = node.parentElement!;
        if (!text || !seen(parent)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const rects = [...range.getClientRects()].filter((r) => r.width > 0);
        // The boxes the text has to stay in: the screen, the control and whatever clips it. A
        // strip that scrolls sideways (tabs, chips) shows the rest by scrolling.
        let left = 0;
        let right = doc.clientWidth;
        let scrolls = false;
        let cut = false;
        for (let a: Element | null = parent; a && a !== document.body; a = a.parentElement) {
          const style = getComputedStyle(a);
          const box = a.getBoundingClientRect();
          if (/auto|scroll/.test(style.overflowX) && a.scrollWidth > a.clientWidth) {
            if (!a.matches('input, textarea, [role=dialog]')) scrolls = true;
          }
          if (scrolls) break;
          if (style.overflowX !== 'visible' || a === control) {
            left = Math.max(left, box.left);
            right = Math.min(right, box.right);
          }
          // An ellipsis is fine where the whole text is still offered.
          if (
            style.textOverflow === 'ellipsis' &&
            a.scrollWidth > a.clientWidth + 1 &&
            !a.closest('[title]')
          ) {
            cut = true;
          }
          // A whole line hidden, not the tall letters some fonts draw above or below theirs.
          if (style.overflowY !== 'visible' && a.scrollHeight > a.clientHeight + 6) {
            if (!/auto|scroll/.test(style.overflowY) && a.clientHeight > 0) cut = true;
          }
        }
        if (scrolls) continue;
        const outside = rects.some((r) => r.left < left - 1.5 || r.right > right + 1.5);
        if (cut || outside) problems.push(`cut off: ${name(control)}: "${text.slice(0, 50)}"`);
      }
    }

    // Two controls over each other. Bars and floating buttons lie over the page on purpose.
    const floating = (el: Element) => {
      for (let a: Element | null = el; a; a = a.parentElement) {
        if (/fixed|sticky/.test(getComputedStyle(a).position)) return a;
      }
      return null;
    };
    /** What of it can be seen: the rest is scrolled away, under the buttons of a dialog, say. */
    const visibleBox = (el: Element) => {
      const { left, right, top, bottom } = el.getBoundingClientRect();
      const box = { left, right, top, bottom };
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        if (!/auto|scroll/.test(getComputedStyle(a).overflowY)) continue;
        const clip = a.getBoundingClientRect();
        box.top = Math.max(box.top, clip.top);
        box.bottom = Math.min(box.bottom, clip.bottom);
      }
      return box;
    };
    const items = controls
      .filter((el) => !el.matches('.MuiFormLabel-root'))
      .map((el) => ({ el, box: visibleBox(el), layer: floating(el) }));
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i]!;
        const b = items[j]!;
        if (a.layer !== b.layer || a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const x = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const y = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (x > 2 && y > 2) problems.push(`overlap: ${name(a.el)} and ${name(b.el)}`);
      }
    }
    return [...new Set(problems)].slice(0, 12);
  });
}
