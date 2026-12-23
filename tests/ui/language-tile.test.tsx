// P5B-1: choosing a language in Settings.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setDateLanguage } from '../../src/core/i18n/dates';
import { setTexts } from '../../src/core/i18n/en';
import { loadTexts } from '../../src/core/i18n/languages';
import { createLanguageStore } from '../../src/logic/language-store';
import { SnackbarProvider } from '../../src/ui/app-shell/snackbar-provider';
import { LanguageStoreContext, useLanguage } from '../../src/ui/language-context';
import { LanguageTile } from '../../src/ui/settings-screen/widgets/language-tile';

afterEach(() => {
  cleanup();
  setTexts('en-US', {});
  setDateLanguage('en-US');
  vi.restoreAllMocks();
});

function Screen() {
  return <LanguageTile key={useLanguage((s) => s.active)} />; // as app.tsx does
}

function setup(load = loadTexts) {
  const store = createLanguageStore({
    storage: null,
    warn: () => undefined,
    browserLanguages: () => ['en-US'],
    load,
  });
  render(
    <StrictMode>
      <LanguageStoreContext value={store}>
        <SnackbarProvider>
          <Screen />
        </SnackbarProvider>
      </LanguageStoreContext>
    </StrictMode>,
  );
  return store;
}

const pick = async (name: string) => {
  fireEvent.click(screen.getByRole('button', { name: /Language/ }));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name }));
};

describe('language tile', () => {
  it('offers the system language and every language by its own name', async () => {
    setup();
    expect(screen.getByRole('button').textContent).toBe('LanguageSystem language');
    fireEvent.click(screen.getByRole('button'));
    const options = within(await screen.findByRole('dialog')).getAllByRole('button');
    expect(options).toHaveLength(37);
    expect(options[0]!.getAttribute('aria-current')).toBe('true');
    expect(screen.getByText('italiano').getAttribute('lang')).toBe('it-IT');
  });

  it('shows the app in the chosen language and returns the focus to the tile', async () => {
    const store = setup();
    await pick('italiano');
    await waitFor(() => expect(store.getState().active).toBe('it-IT'));
    const button = await screen.findByRole('button', { name: /Lingua/ });
    expect(button.textContent).toBe('Linguaitaliano');
    await waitFor(() => expect(document.activeElement).toBe(button));
    expect(document.documentElement.lang).toBe('it-IT');
  });

  it('forgets a language still loading when the page is left', async () => {
    let arrive = () => undefined as void;
    const store = setup(
      (tag) => new Promise((ok) => (arrive = () => void loadTexts(tag).then(ok))),
    );
    await pick('italiano');
    cleanup();
    arrive();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(store.getState()).toMatchObject({ choice: null, active: 'en-US' });
  });

  it('says so when a language cannot be loaded, and stays as it was', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const store = setup(() => Promise.reject(new Error('offline')));
    await pick('italiano');
    expect(await screen.findByText(/^The language could not be loaded/)).toBeTruthy();
    expect(store.getState()).toMatchObject({ choice: null, active: 'en-US' });
  });
});
