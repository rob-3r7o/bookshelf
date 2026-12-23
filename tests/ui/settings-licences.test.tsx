// @vitest-environment jsdom
// P5A-12: the third-party licences screen: loading, the list, and a list that cannot be had.
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LicenceData } from '../../src/core/licences-data';
import { renderRoutes } from './helpers/app-harness';
import { setViewportWidth } from './helpers/viewport';

const DATA: LicenceData = {
  packages: [
    { name: 'alpha', version: '1.0.0', licence: 'MIT', texts: [0], notices: [1] },
    { name: 'beta', version: '2.0.0', licence: 'ISC', texts: [0], notices: [] },
  ],
  texts: ['The shared licence text', 'The notice of alpha'],
};
const ok = () => Promise.resolve(new Response(JSON.stringify(DATA)));

beforeEach(() => {
  setViewportWidth(390);
  window.history.replaceState({ idx: 0 }, '');
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const entry = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) });

describe('third-party licences', () => {
  it('lists every package with version and licence, and opens its texts', async () => {
    const request = vi.fn(ok);
    vi.stubGlobal('fetch', request);
    renderRoutes(['/settings/licences']);
    expect(await screen.findByRole('button', { name: /^alpha/ })).toBeTruthy();
    expect(request).toHaveBeenCalledWith('/licences.json');
    expect(entry('alpha').textContent).toContain('1.0.0 · MIT');
    expect(entry('beta').textContent).toContain('2.0.0 · ISC');
    expect(screen.queryByText('The shared licence text')).toBeNull();

    fireEvent.click(entry('alpha'));
    expect(entry('alpha').getAttribute('aria-expanded')).toBe('true');
    expect(await screen.findByText('The shared licence text')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Notice' })).toBeTruthy();
    expect(screen.getByText('The notice of alpha')).toBeTruthy();
  });

  it.each([
    ['offline', () => Promise.reject(new TypeError('offline'))],
    ['not found', () => Promise.resolve(new Response('', { status: 404 }))],
    ['the app page instead', () => Promise.resolve(new Response('<!doctype html>'))],
  ])('%s: says so, and Try again loads it', async (_, failing) => {
    const request = vi.fn(failing);
    vi.stubGlobal('fetch', request);
    renderRoutes(['/settings/licences']);
    expect((await screen.findByRole('alert')).textContent).toBe('Could not load the licences.');

    request.mockImplementation(ok);
    const retry = screen.getByRole('button', { name: 'Try again' });
    retry.focus();
    fireEvent.click(retry);
    await waitFor(() => expect(document.activeElement).toBe(entry('alpha')));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
