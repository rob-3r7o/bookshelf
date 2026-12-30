import { describe, expect, it } from 'vitest';
import { movesToSection } from '../../src/ui/app-shell/use-section-link';

describe('movesToSection', () => {
  it.each([
    // [to, entry, first page of the history, what it does]
    ['/discover', 0, '/', [{ to: '/discover', replace: false }]],
    ['/statistics', 1, '/', [{ to: '/statistics', replace: true }]],
    ['/', 1, '/', [{ back: 1 }]],
    ['/', 0, '/', [{ to: '/', replace: true }]],
    // From a page deeper down, on a computer.
    ['/', 3, '/', [{ back: 3 }]],
    ['/statistics', 3, '/', [{ back: 2 }, { to: '/statistics', replace: true }]],
    // The app opens with Discover: that is the bottom.
    ['/', 0, '/discover', [{ to: '/', replace: false }]],
    ['/statistics', 1, '/discover', [{ to: '/statistics', replace: true }]],
    ['/discover', 1, '/discover', [{ back: 1 }]],
    // Opened somewhere else, or not known: Books becomes the bottom.
    ['/', 2, '/settings/account', [{ back: 2 }, { to: '/', replace: true }]],
    ['/', 0, '/book/5', [{ to: '/', replace: true }]],
    [
      '/statistics',
      0,
      '/book/5',
      [
        { to: '/', replace: true },
        { to: '/statistics', replace: false },
      ],
    ],
    [
      '/statistics',
      2,
      null,
      [{ back: 2 }, { to: '/', replace: true }, { to: '/statistics', replace: false }],
    ],
  ] as const)('to %s from entry %i over %s', (path, index, first, moves) => {
    expect(movesToSection(path, index, first)).toEqual(moves);
  });
});
