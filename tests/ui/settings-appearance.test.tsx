// @vitest-environment jsdom
// P5A-7: the Appearance and accent screens.
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RatingType } from '../../src/core/constants/enums/rating-type';
import { fontStatus } from '../../src/core/themes/font-status';
import { renderRoutes } from './helpers/app-harness';
import { setViewportWidth } from './helpers/viewport';

// Loaded on demand by the app. Loaded here first, so that no test waits for a cold import.
await import('../../src/ui/settings-screen/settings-apperance-screen');
await import('../../src/ui/settings-screen/settings-accent-screen');

beforeEach(() => {
  setViewportWidth(390);
  window.history.replaceState({ idx: 0 }, '');
  fontStatus.setState({}, true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const tile = (name: RegExp) => screen.findByRole('button', { name });

async function choose(tileName: RegExp, dialogName: string, option: string) {
  const trigger = await tile(tileName);
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = await screen.findByRole('dialog', { name: dialogName });
  fireEvent.click(within(dialog).getByRole('button', { name: option }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(document.activeElement).toBe(trigger);
  return trigger;
}

describe('Appearance screen', () => {
  it('stores mode, dark style and rating display, and keeps the mode with the style', async () => {
    const { theme, stores } = renderRoutes(['/settings/appearance']);
    const mode = await choose(/App theme mode/, 'Select theme mode', 'Light mode');
    expect(mode.textContent).toContain('Light mode');
    await choose(/Dark mode style/, 'Dark mode style', 'AMOLED dark mode');
    expect(theme.getState()).toMatchObject({ themeMode: 'light', amoledDark: true });
    const rating = await choose(
      /Rating display type/,
      'Select rating display type',
      'Rating as number',
    );
    expect(stores.ratingType.getState().ratingType).toBe(RatingType.number);
    expect(rating.textContent).toContain('Rating as number');
  });

  it('lists the fonts, previews only loaded ones and says when one is not offline', async () => {
    const { theme } = renderRoutes(['/settings/appearance']);
    fontStatus.setState({ Lato: 'ready' });
    fireEvent.click(await tile(/^Font/));
    const dialog = await screen.findByRole('dialog', { name: 'Select font' });
    expect(within(dialog).getAllByRole('button')).toHaveLength(16);
    expect(getComputedStyle(within(dialog).getByText('Lato')).fontFamily).toContain('Lato');
    expect(getComputedStyle(within(dialog).getByText('Inter')).fontFamily).not.toContain('Inter');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Playfair Display' }));
    expect(theme.getState().fontFamily).toBe('PlayfairDisplay');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    act(() => fontStatus.setState({ PlayfairDisplay: 'online-only' }));
    expect(screen.getByTestId('font-status').textContent).toBe(
      'This font is not available offline yet.',
    );
    act(() => fontStatus.setState({ PlayfairDisplay: 'failed' }));
    expect(screen.getByRole('status').textContent).toBe('This font could not be loaded.');
  });
});

describe('Accent screen', () => {
  it('applies a standard colour, a typed one and the default at once', async () => {
    const { theme } = renderRoutes(['/settings/accent']);
    const fallback = await screen.findByRole('button', { name: 'Default color' });
    expect(fallback.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getAllByRole('button', { pressed: false })).toHaveLength(19);
    fireEvent.click(screen.getByRole('button', { name: 'Teal' }));
    expect(theme.getState().primaryColor).toBe(0x009688);
    const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Color code' });
    // The page may still be connecting to the store when it is first seen.
    await waitFor(() => expect(field.value).toBe('#009688'));

    fireEvent.change(field, { target: { value: '12ab' } });
    expect(theme.getState().primaryColor).toBe(0x009688);
    fireEvent.blur(field);
    expect(field.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(field, { target: { value: '12abEF' } });
    expect(theme.getState().primaryColor).toBe(0x12abef);
    expect(field.getAttribute('aria-invalid')).toBe('false');
    fireEvent.blur(field);
    expect(field.value).toBe('#12ABEF');

    fireEvent.change(screen.getByLabelText('Select color'), { target: { value: '#ff0000' } });
    expect(theme.getState().primaryColor).toBe(0xff0000);
    fireEvent.click(fallback);
    expect(theme.getState().primaryColor).toBeNull();
  });

  it('goes back to Appearance on a direct entry', async () => {
    const { router } = renderRoutes(['/settings/accent']);
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/appearance'));
  });
});
