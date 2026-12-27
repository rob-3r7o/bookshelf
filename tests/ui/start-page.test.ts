// plans/phase-10.md contract 8: the app opens with Discover only when that was chosen, when the app
// is opened at `/` and once for each tab. No Dart counterpart.
import { describe, expect, it, vi } from 'vitest';
import { openStartPage } from '../../src/ui/app-shell/start-page';

/** What a page load looks like: the address, the kind of load and what the tab remembers. */
function load({
  address = '/',
  type = 'navigate',
  tab = new Map<string, string>(),
  blocked = false,
}: {
  address?: string;
  /** Null: the browser does not tell. */
  type?: NavigationTimingType | null;
  tab?: Map<string, string>;
  blocked?: boolean;
} = {}) {
  const [pathname, query = ''] = address.split('?');
  const replaceState = vi.fn();
  const storage = {
    getItem: (key: string) => tab.get(key) ?? null,
    setItem: (key: string, value: string) => void tab.set(key, value),
  };
  const win = {
    get sessionStorage() {
      if (blocked) throw new DOMException('The operation is insecure.', 'SecurityError');
      return storage;
    },
    performance: type === null ? {} : { getEntriesByType: () => [{ type }] },
    location: { pathname, search: query && `?${query}` },
    history: { state: null, replaceState },
  } as unknown as Window;
  return { win, tab, replaceState };
}

/** Where the address went; null when it stayed. */
const opened = (options?: Parameters<typeof load>[0], discover = true) => {
  const { win, replaceState } = load(options);
  openStartPage(discover, win);
  return (replaceState.mock.calls[0]?.[2] as string | undefined) ?? null;
};

describe('openStartPage', () => {
  it('leads to Discover when the app is opened at `/`, replacing the entry', () => {
    const { win, replaceState } = load();
    openStartPage(true, win);
    expect(replaceState.mock.calls).toEqual([[null, '', '/discover']]);
  });

  it('leaves the books where Discover was not chosen', () => {
    expect(opened({}, false)).toBeNull();
  });

  it.each([
    '/book/3',
    '/statistics',
    '/add/share',
    '/add/share-cover',
    '/?list=for-later',
    '/?x=1',
  ])('does not move %s', (address) => expect(opened({ address })).toBeNull());

  it.each(['reload', 'back_forward'] as const)('is not for a %s', (type) =>
    expect(opened({ type })).toBeNull(),
  );

  it('asks once for each tab, whichever page was first', () => {
    for (const address of ['/', '/statistics']) {
      const tab = new Map<string, string>();
      openStartPage(true, load({ address, tab }).win);
      expect(opened({ tab })).toBeNull();
    }
  });

  it('notes the visit also while Discover is not the start page', () => {
    const tab = new Map<string, string>();
    openStartPage(false, load({ tab }).win);
    expect(opened({ tab })).toBeNull();
  });

  it('works without session storage, and still knows a reload', () => {
    expect(opened({ blocked: true })).toBe('/discover');
    expect(opened({ blocked: true, type: 'reload' })).toBeNull();
    expect(opened({ blocked: true, type: 'back_forward' })).toBeNull();
    expect(opened({ blocked: true, address: '/book/1' })).toBeNull();
  });

  it('works where the kind of page load is not told', () => {
    expect(opened({ type: null })).toBe('/discover');
  });
});
