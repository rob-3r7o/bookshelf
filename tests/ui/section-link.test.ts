import { describe, expect, it } from 'vitest';
import { stepToSection } from '../../src/ui/app-shell/use-section-link';

describe('stepToSection', () => {
  it.each([
    // [to, entry, first page of the history, what it does]
    ['/discover', 0, '/', { kind: 'push' }],
    ['/statistics', 1, '/', { kind: 'replace' }],
    ['/', 1, '/', { kind: 'back', by: 1, thenReplace: false }],
    ['/', 0, '/', { kind: 'replace' }],
    // From a page deeper down, on a computer.
    ['/', 3, '/', { kind: 'back', by: 3, thenReplace: false }],
    ['/statistics', 3, '/', { kind: 'back', by: 2, thenReplace: true }],
    // The app opens with Discover: that is the bottom.
    ['/', 0, '/discover', { kind: 'push' }],
    ['/statistics', 1, '/discover', { kind: 'replace' }],
    ['/discover', 1, '/discover', { kind: 'back', by: 1, thenReplace: false }],
    // Opened somewhere else, or not known: Books becomes the bottom.
    ['/', 2, '/settings/account', { kind: 'back', by: 2, thenReplace: true }],
    ['/', 0, '/book/5', { kind: 'replace' }],
    ['/', 1, null, { kind: 'back', by: 1, thenReplace: true }],
  ] as const)('to %s from entry %i over %s', (path, index, first, step) => {
    expect(stepToSection(path, index, first)).toEqual(step);
  });
});
