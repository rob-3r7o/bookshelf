// Contract 6: URL helpers, ?list= precedence, back fallback decision.
import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import {
  canGoBackInApp,
  homePath,
  listSlug,
  parseListParam,
  paths,
  resolveActiveList,
  sectionOfPath,
  showsBottomNav,
} from '../../src/ui/app-shell/routes';

const ORDER = [BookStatus.read, BookStatus.inProgress, BookStatus.forLater, BookStatus.unfinished];

describe('similar-books URLs', () => {
  it('encodes every awkward character so the value stays one path segment', () => {
    const nasty = 'a/b % c?d#e+f g';
    const url = paths.similar('tag', nasty);
    expect(url).toBe('/similar/tag/a%2Fb%20%25%20c%3Fd%23e%2Bf%20g');
    expect(url.slice('/similar/tag/'.length)).not.toMatch(/[/?# +]/);
    expect(decodeURIComponent(url.slice('/similar/tag/'.length))).toBe(nasty);
  });

  it('builds the author and publisher URLs the same way', () => {
    expect(paths.similar('author', 'Ursula K. Le Guin')).toBe(
      '/similar/author/Ursula%20K.%20Le%20Guin',
    );
    expect(paths.similar('publisher', 'Tor/Forge')).toBe('/similar/publisher/Tor%2FForge');
  });
});

describe('book URLs', () => {
  it('builds the book, edit and duplicate paths', () => {
    expect(paths.book(7)).toBe('/book/7');
    expect(paths.bookEdit(7)).toBe('/book/7/edit');
    expect(paths.bookDuplicate(7)).toBe('/book/7/duplicate');
  });
});

describe('?list= handling', () => {
  it('round-trips the four slugs', () => {
    for (const status of ORDER) expect(parseListParam(listSlug(status))).toBe(status);
    expect(listSlug(BookStatus.inProgress)).toBe('in-progress');
    expect(homePath(BookStatus.forLater)).toBe('/?list=for-later');
    expect(homePath()).toBe('/');
  });

  it('ignores missing and unknown values', () => {
    for (const v of [null, undefined, '', 'READ', 'in_progress', 'finished', '1']) {
      expect(parseListParam(v)).toBeNull();
    }
  });

  it('lets a valid query win over the stored tab', () => {
    expect(resolveActiveList('for-later', ORDER, 0)).toBe(BookStatus.forLater);
    expect(resolveActiveList('read', ORDER, 3)).toBe(BookStatus.read);
  });

  it('falls back to the stored tab (in the user list order) without a valid query', () => {
    const custom = [
      BookStatus.unfinished,
      BookStatus.read,
      BookStatus.inProgress,
      BookStatus.forLater,
    ];
    expect(resolveActiveList(null, custom, 0)).toBe(BookStatus.unfinished);
    expect(resolveActiveList('bogus', custom, 2)).toBe(BookStatus.inProgress);
  });

  it('clamps a stored index that no longer exists', () => {
    expect(resolveActiveList(null, ORDER, 9)).toBe(BookStatus.read);
    expect(resolveActiveList(null, ORDER, -1)).toBe(BookStatus.read);
  });
});

describe('canGoBackInApp', () => {
  it('is true only when React Router recorded an earlier in-app entry', () => {
    expect(canGoBackInApp(null)).toBe(false);
    expect(canGoBackInApp({})).toBe(false);
    expect(canGoBackInApp({ idx: 0, key: 'abc' })).toBe(false); // first entry, even after a replace
    expect(canGoBackInApp({ idx: 1 })).toBe(true);
    expect(canGoBackInApp({ idx: '1' })).toBe(false);
  });
});

describe('sections', () => {
  it('maps paths to navigation sections', () => {
    expect(sectionOfPath('/')).toBe('books');
    expect(sectionOfPath('/book/3/edit')).toBe('books');
    expect(sectionOfPath('/search')).toBe('books');
    expect(sectionOfPath('/similar/tag/x')).toBe('books');
    expect(sectionOfPath('/display')).toBe('books');
    expect(sectionOfPath('/statistics')).toBe('statistics');
    expect(sectionOfPath('/trash')).toBe('trash');
    expect(sectionOfPath('/settings')).toBe('settings');
    expect(sectionOfPath('/statisticsx')).toBe('books');
  });

  it('shows the phone bottom bar only on Books and Statistics', () => {
    expect(showsBottomNav('/')).toBe(true);
    expect(showsBottomNav('/statistics')).toBe(true);
    expect(showsBottomNav('/trash')).toBe(false);
    expect(showsBottomNav('/book/1')).toBe(false);
  });
});
