// @vitest-environment jsdom
// P5A-8: a started download keeps its bytes for a minute (plans/phase-5a.md contract 6).
import { afterEach, expect, it, vi } from 'vitest';
import { downloadFile } from '../../src/ui/settings-screen/download-file';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('saves under the given name and lets the object URL go a minute later', () => {
  vi.useFakeTimers();
  const revoke = vi.fn();
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:x', revokeObjectURL: revoke });
  const saved: string[][] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push([this.getAttribute('href')!, this.download]);
  });

  downloadFile(new Blob(['x']), 'mine.backup');
  expect(saved).toEqual([['blob:x', 'mine.backup']]);
  expect(document.querySelector('a')).toBeNull();
  vi.advanceTimersByTime(59_999);
  expect(revoke).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(revoke).toHaveBeenCalledWith('blob:x');
});
