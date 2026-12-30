// @vitest-environment jsdom
// P5A-5: the Settings screen, its routes, the default format dialog and Back.
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BookFormat } from '../../src/core/constants/enums/book-format';
import { paths } from '../../src/ui/app-shell/routes';
import { renderRoutes } from './helpers/app-harness';
import { setViewportWidth } from './helpers/viewport';

beforeEach(() => {
  setViewportWidth(390);
  window.history.replaceState({ idx: 0 }, '');
});
afterEach(cleanup);

const SUBSCREENS = [
  [paths.settingsListsOrder, 'route-settings-lists-order', 'Book lists order'],
  [paths.settingsDefaultTags, 'route-settings-default-tags', 'Default tags for new books'],
  [paths.settingsMissingCovers, 'route-settings-missing-covers', 'Download missing covers'],
  [paths.settingsMissingGenres, 'route-settings-missing-genres', 'Find missing genres'],
  [paths.settingsBackup, 'route-settings-backup', 'Backup'],
  [paths.settingsAppearance, 'route-settings-appearance', 'Appearance'],
  [paths.settingsAccent, 'route-settings-accent', 'Select accent color'],
  [paths.settingsLicences, 'route-settings-licences', 'Third-party licences'],
  [paths.settingsDiagnostics, 'route-settings-diagnostics', 'Diagnostics'],
  [paths.settingsAccount, 'route-settings-account', 'Account'],
  [paths.settingsPrivacy, 'route-settings-privacy', 'Privacy'],
] as const;

describe('Settings screen', () => {
  it('lists the tiles in order, each internal one a link to its route', async () => {
    renderRoutes(['/settings']);
    const root = await screen.findByTestId('route-settings');
    const tiles = [...root.querySelectorAll('a, button')].map((el) => [
      el.querySelector('.MuiListItemText-primary')?.textContent,
      el.getAttribute('href') ?? el.tagName,
    ]);
    expect(tiles).toEqual([
      ['Deleted books', '/trash'],
      ['Default books format', 'BUTTON'],
      ['Book lists order', '/settings/lists-order'],
      ['Default tags for new books', '/settings/default-tags'],
      ['Download missing covers', '/settings/missing-covers'],
      ['Find missing genres', '/settings/missing-genres'],
      ['Account', '/settings/account'],
      ['Backup and restore', '/settings/backup'],
      ['Appearance', '/settings/appearance'],
      ['Language', 'BUTTON'],
      ['Open the app with', 'BUTTON'],
      ['Source code', 'https://github.com/rob-3r7o/bookshelf'],
      ['Licence', 'https://github.com/rob-3r7o/bookshelf/blob/main/LICENSE'],
      ['Third-party licences', '/settings/licences'],
      ['Privacy', '/settings/privacy'],
      ['Diagnostics', '/settings/diagnostics'],
      ['Openreads source code', 'https://github.com/mateusz-bak/openreads'],
      ['Sponsor the author of Openreads', 'https://github.com/sponsors/mateusz-bak'],
    ]);
    for (const link of root.querySelectorAll('a[href^="https:"]')) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    }
  });

  it('stores the format chosen in the dialog and shows it on the tile', async () => {
    const { stores } = renderRoutes(['/settings']);
    const tile = await screen.findByRole('button', { name: /Default books format/ });
    expect(tile.textContent).toContain('Paperback');
    tile.focus();
    fireEvent.click(tile);
    const dialog = await screen.findByRole('dialog', { name: 'Default books format' });
    const current = within(dialog).getByRole('button', { name: 'Paperback' });
    expect(current.getAttribute('aria-current')).toBe('true');
    expect(document.activeElement).toBe(current);
    fireEvent.click(within(dialog).getByRole('button', { name: 'E-book' }));
    expect(stores.defaultFormat.getState().bookFormat).toBe(BookFormat.ebook);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(tile.textContent).toContain('E-book');
    expect(document.activeElement).toBe(tile);
  });

  it('stores the page the app opens with, chosen in the dialog, and shows it on the tile', async () => {
    const { stores } = renderRoutes(['/settings']);
    const tile = await screen.findByRole('button', { name: /Open the app with/ });
    expect(tile.textContent).toContain('Books');
    for (const [label, startPage] of [
      ['Discover', true],
      ['Books', false],
    ] as const) {
      tile.focus();
      fireEvent.click(tile);
      const dialog = await screen.findByRole('dialog', { name: 'Open the app with' });
      expect(within(dialog).getAllByRole('button')).toHaveLength(2);
      const current = within(dialog).getByRole('button', {
        name: startPage ? 'Books' : 'Discover',
      });
      expect(current.getAttribute('aria-current')).toBe('true');
      expect(document.activeElement).toBe(current);
      fireEvent.click(within(dialog).getByRole('button', { name: label }));
      expect(stores.discoverPrefs.getState().startPage).toBe(startPage);
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(tile.textContent).toContain(label);
      expect(document.activeElement).toBe(tile);
    }
  });

  it.each(SUBSCREENS)('%s: title, and Back on direct entry goes to the parent', async (...c) => {
    const [path, testId, title] = c;
    const { router } = renderRoutes([path]);
    expect(await screen.findByTestId(testId)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    const parent = path === paths.settingsAccent ? paths.settingsAppearance : paths.settings;
    await waitFor(() => expect(router.state.location.pathname).toBe(parent));
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it.each([390, 1440])('Back on a direct entry of /settings goes home (%i px)', async (width) => {
    setViewportWidth(width);
    const { router } = renderRoutes(['/settings']);
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(router.state.historyAction).toBe('REPLACE');
  });
});
