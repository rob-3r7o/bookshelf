// @vitest-environment jsdom
// The account page's states, with the server's answers played by a fake fetch.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ACCOUNT_KEY,
  PENDING_KEY,
  PENDING_MS,
  WHO_COOKIE,
} from '../../src/logic/account/account-device';
import type { Library } from '../../src/core/helpers/backup/backup-general';
import {
  AppLibraryContext,
  AppStoresContext,
  type AppStores,
} from '../../src/ui/app-shell/app-stores';
import { SnackbarProvider } from '../../src/ui/app-shell/snackbar-provider';
import { SettingsAccountScreen } from '../../src/ui/settings-screen/settings-account-screen';
import { stubLibrary, stubStores } from './helpers/app-harness';

type Reply = [status: number, body: unknown] | 'offline' | 'html';

/** What each address answers, in turn; the last answer stays. */
let server: Record<string, Reply[]>;
let asked: { path: string; method: string; body: unknown }[];
let go: ReturnType<typeof vi.fn<(address: string) => void>>;
let cookies: string;
let lib: Library;
let stores: AppStores;

beforeEach(() => {
  localStorage.clear();
  lib = stubLibrary();
  stores = stubStores(lib);
  server = { session: [[200, { accountId: null }]] };
  asked = [];
  go = vi.fn();
  cookies = '';
  // jsdom refuses a Secure cookie on its http address.
  vi.spyOn(document, 'cookie', 'get').mockImplementation(() => cookies);
  vi.spyOn(document, 'cookie', 'set').mockImplementation((line) => {
    if (line.startsWith(`${WHO_COOKIE}=;`)) cookies = '';
  });
  vi.stubGlobal('fetch', (address: string, init?: RequestInit) => {
    const path = address.replace('/api/auth/', '');
    asked.push({
      path,
      method: init?.method ?? 'GET',
      body: init?.body === undefined ? undefined : JSON.parse(init.body as string),
    });
    const queue = server[path] ?? [];
    const reply = (queue.length > 1 ? queue.shift() : queue[0]) ?? [404, { error: 'not-found' }];
    if (reply === 'offline') return Promise.reject(new TypeError('offline'));
    if (reply === 'html') return Promise.resolve(new Response('<!doctype html>', { status: 200 }));
    return Promise.resolve(Response.json(reply[1], { status: reply[0] }));
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const page = () => (
  <MemoryRouter>
    <SnackbarProvider>
      <AppLibraryContext.Provider value={lib}>
        <AppStoresContext.Provider value={stores}>
          <SettingsAccountScreen go={go} />
        </AppStoresContext.Provider>
      </AppLibraryContext.Provider>
    </SnackbarProvider>
  </MemoryRouter>
);
const show = () => render(<StrictMode>{page()}</StrictMode>);

const button = (name: string | RegExp) => screen.getByRole('button', { name });
/** A click, with the answers it brings. */
const click = (element: HTMLElement) =>
  act(() => {
    fireEvent.click(element);
    return Promise.resolve();
  });
const press = (name: string | RegExp) => click(button(name));
const heading = () => screen.getByRole('heading', { level: 2 });
const note = () => screen.getByRole('note');
const said = () => screen.getByRole('status').textContent;
const stored = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null') as unknown;
const posts = () => asked.filter((a) => a.method === 'POST');

const signedIn = (email: string | null = 'ann@example.com', accountId = 'a1') => {
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ accountId, email }));
  server.session = [[200, { accountId }]];
};
const waiting = (more: object = {}) =>
  localStorage.setItem(PENDING_KEY, JSON.stringify({ mark: 'K7QF', at: Date.now(), ...more }));
const type = (code: string) =>
  fireEvent.change(screen.getByRole('textbox', { name: '8-digit code' }), {
    target: { value: code },
  });
/** The page that asks whether to sign in as `email`, reached with the right code. */
const asksAbout = async (email = 'ann@example.com') => {
  waiting();
  server.code = [[200, { email, handle: 'h1' }]];
  show();
  type('12345678');
  await press('Continue');
};

describe('signed out', () => {
  it('says that an account is optional, and links to the privacy page', async () => {
    show();
    expect(screen.getByText(/An account is optional/)).toBeTruthy();
    expect(button('Sign in with Google')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'How Bookshelf handles your data' }).getAttribute('href'),
    ).toBe('/settings/privacy');
    await waitFor(() => expect(asked.length).toBeGreaterThan(0));
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('goes to Google, and offers the field for a code', async () => {
    server.start = [[200, { url: 'https://accounts.google.com/x', mark: 'K7QF' }]];
    show();
    await press('Sign in with Google');
    expect(go).toHaveBeenCalledWith('https://accounts.google.com/x');
    expect(posts()).toEqual([{ path: 'start', method: 'POST', body: {} }]);
    // Already on the device when the browser leaves: the app may be closed meanwhile.
    expect(stored(PENDING_KEY)).toMatchObject({ mark: 'K7QF' });
    expect(said()).toBe('Opening Google…');
    await waitFor(() => expect(heading().textContent).toBe('Waiting for the code'), {
      timeout: 3000,
    });
    expect(screen.getByText('The page with the code shows the same mark: K7QF')).toBeTruthy();
    // Moved just after the view is drawn.
    await waitFor(() => expect(document.activeElement).toBe(heading()));
  });

  it.each<[string, Reply, RegExp]>([
    ['too many', [429, { error: 'too-many' }], /Too many sign-ins/],
    ['no server part', [404, { error: 'not-found' }], /not available right now/],
    ['offline', 'offline', /not available right now/],
    ['not JSON', 'html', /not available right now/],
    [
      'a script address',
      [200, { url: 'javascript:alert(1)', mark: 'x' }],
      /not available right now/,
    ],
  ])('stays when the start answers: %s', async (_, reply, message) => {
    server.start = [reply];
    show();
    await press('Sign in with Google');
    expect(note().textContent).toMatch(message);
    expect(go).not.toHaveBeenCalled();
    expect(stored(PENDING_KEY)).toBeNull();
    expect(button('Sign in with Google')).toBeTruthy();
  });
});

describe('waiting for the code', () => {
  it('is there after the app was opened again, until the sign-in has run out', () => {
    waiting();
    show();
    expect(heading().textContent).toBe('Waiting for the code');
    cleanup();
    waiting({ at: Date.now() - PENDING_MS });
    show();
    expect(button('Sign in with Google')).toBeTruthy();
  });

  it('asks for 8 digits without asking the server, and keeps the tries', async () => {
    waiting();
    show();
    type('1234');
    await press('Continue');
    expect(screen.getByRole('textbox').getAttribute('aria-invalid')).toBe('true');
    expect(said()).toBe('The code has 8 digits.');
    expect(posts()).toEqual([]);
    expect(document.activeElement).toBe(screen.getByRole('textbox'));
  });

  it('takes the code with spaces, says what was wrong, then shows whose account it is', async () => {
    waiting();
    server.code = [
      [403, { error: 'wrong', left: 4 }],
      [200, { email: 'ann@example.com', handle: 'h1' }],
    ];
    server.confirm = [[200, { accountId: 'a1' }]];
    show();
    type('0000 0000');
    await press('Continue');
    expect(said()).toBe('That is not the code. Tries left: 4');
    type(' 1234 5678 ');
    await press('Continue');
    expect(posts()[1]).toEqual({
      path: 'code',
      method: 'POST',
      body: { code: '12345678', mark: 'K7QF' },
    });
    expect(heading().textContent).toBe('Sign in as ann@example.com?');
    expect(document.activeElement).toBe(heading());
    // Nobody is signed in yet, and neither the address nor the handle is stored.
    expect(localStorage.length).toBe(0);
    await press('Yes, sign in');
    expect(posts()[2]).toEqual({ path: 'confirm', method: 'POST', body: { handle: 'h1' } });
    expect(heading().textContent).toBe('You are signed in');
    expect(screen.getByText('Google account: ann@example.com')).toBeTruthy();
    expect(stored(ACCOUNT_KEY)).toEqual({ accountId: 'a1', email: 'ann@example.com' });
    expect(stored(PENDING_KEY)).toBeNull();
  });

  it.each<[string, Reply, RegExp, string | null]>([
    ['over', [410, { error: 'over' }], /no longer valid/, null],
    ['offline', 'offline', /not available right now/, 'Waiting for the code'],
    ['an answer of its own', [503, {}], /not available/, 'Waiting for the code'],
  ])('when the code is answered: %s', async (_, reply, message, stays) => {
    waiting();
    server.code = [reply];
    show();
    type('12345678');
    await press('Continue');
    expect(note().textContent).toMatch(message);
    if (stays) expect(heading().textContent).toBe(stays);
    else expect(button('Sign in with Google')).toBeTruthy();
  });

  it.each<[string, Reply, RegExp, boolean]>([
    ['over', [410, { error: 'over' }], /no longer valid/, false],
    ['full', [507, { error: 'full' }], /No new accounts/, false],
    ['offline', 'offline', /not available right now/, true],
  ])('when the yes is answered: %s', async (_, reply, message, stays) => {
    server.confirm = [reply];
    await asksAbout();
    await press('Yes, sign in');
    expect(note().textContent).toMatch(message);
    expect(screen.queryByRole('button', { name: 'Yes, sign in' }) !== null).toBe(stays);
    expect(stored(ACCOUNT_KEY)).toBeNull();
  });

  it('is left with Cancel, or with No to the account', async () => {
    waiting();
    show();
    await press('Cancel');
    expect(button('Sign in with Google')).toBeTruthy();
    expect(stored(PENDING_KEY)).toBeNull();
    cleanup();
    asked = [];
    await asksAbout('eve@example.com');
    await press('No, do not sign in');
    expect(button('Sign in with Google')).toBeTruthy();
    expect(stored(PENDING_KEY)).toBeNull();
    expect(posts().map((a) => a.path)).toEqual(['code']);
  });

  it('starts again when the app is opened anew before the yes', async () => {
    await asksAbout();
    cleanup();
    show();
    expect(button('Sign in with Google')).toBeTruthy();
  });
});

describe('a newer sign-in in another tab', () => {
  it('is said, with the way to start again, and its record is left alone', async () => {
    waiting();
    server.code = [[409, { error: 'displaced' }]];
    show();
    type('12345678');
    waiting({ mark: 'M4RK' });
    await press('Continue');
    expect(note().textContent).toMatch(/newer sign-in .* No try was used up/);
    expect(button('Sign in with Google')).toBeTruthy();
    expect(stored(PENDING_KEY)).toMatchObject({ mark: 'M4RK' });
    expect(document.activeElement).toBe(heading());
  });

  it('offers it also while signed in', async () => {
    signedIn();
    waiting();
    server.code = [[409, { error: 'displaced' }]];
    show();
    type('12345678');
    await press('Continue');
    expect(heading().textContent).toBe('You are signed in');
    expect(button('Sign in again')).toBeTruthy();
  });
});

describe('the stored sign-in that another tab has replaced', () => {
  const newer = () => waiting({ mark: 'M4RK', at: Date.now() + 1 });

  it.each<[string, Reply | null]>([
    ['cancelling', null],
    ['learning that it is over', [410, { error: 'over' }]],
    ['the right code', [200, { email: 'ann@example.com', handle: 'h1' }]],
  ])('stays after %s here', async (_, reply) => {
    waiting();
    if (reply) server.code = [reply];
    show();
    newer();
    if (reply) {
      type('12345678');
      await press('Continue');
    } else await press('Cancel');
    expect(stored(PENDING_KEY)).toMatchObject({ mark: 'M4RK' });
  });

  it('is not written over once the browser has left for Google', async () => {
    server.start = [[200, { url: 'https://accounts.google.com/x', mark: 'K7QF' }]];
    show();
    await press('Sign in with Google');
    newer();
    await screen.findByRole('button', { name: 'Continue' }, { timeout: 3000 });
    expect(stored(PENDING_KEY)).toMatchObject({ mark: 'M4RK' });
  });

  it('is not cleared by the note of an older sign-in, which hides nothing', async () => {
    waiting({ mark: 'M4RK' });
    cookies = `${WHO_COOKIE}=a1.K7QF.ann%40example.com`;
    server.session = [[200, { accountId: 'a1' }]];
    show();
    expect(heading().textContent).toBe('Waiting for the code');
    await waitFor(() => expect(stored(ACCOUNT_KEY)).toMatchObject({ accountId: 'a1' }));
    await waitFor(() => expect(cookies).toBe(''));
    expect(stored(PENDING_KEY)).toMatchObject({ mark: 'M4RK' });
    expect(heading().textContent).toBe('Waiting for the code');
  });
});

describe('the field for the code', () => {
  it('is empty when a new sign-in begins', async () => {
    waiting();
    server.code = [[410, { error: 'over' }]];
    server.start = [[200, { url: 'https://accounts.google.com/x', mark: 'M4RK' }]];
    show();
    type('12345678');
    await press('Continue');
    await press('Sign in with Google');
    const field = await screen.findByRole<HTMLInputElement>('textbox', {}, { timeout: 3000 });
    expect(field.value).toBe('');
  });
});

describe('back from Google in the same browser', () => {
  it('takes the whole address from the note, dots and all', async () => {
    cookies = `${WHO_COOKIE}=a1.K7QF.ann.b.smith%40example.co.uk`;
    server.session = [[200, { accountId: 'a1' }]];
    show();
    await screen.findByText('Google account: ann.b.smith@example.co.uk');
  });

  it('takes no address from the note of another account', async () => {
    cookies = `${WHO_COOKIE}=a9.K7QF.eve%40example.com`;
    server.session = [[200, { accountId: 'a1' }]];
    show();
    await waitFor(() => expect(stored(ACCOUNT_KEY)).toEqual({ accountId: 'a1', email: null }));
    expect(screen.queryByText(/eve@/)).toBeNull();
  });

  it('keeps who it is on the device and deletes the note', async () => {
    waiting();
    cookies = `other=1; ${WHO_COOKIE}=a1.K7QF.ann%40example.com`;
    server.session = [[200, { accountId: 'a1' }]];
    show();
    expect(heading().textContent).toBe('Checking whether you are signed in…');
    await screen.findByText('Google account: ann@example.com');
    expect(stored(ACCOUNT_KEY)).toEqual({ accountId: 'a1', email: 'ann@example.com' });
    expect(stored(PENDING_KEY)).toBeNull();
    expect(cookies).toBe('');
  });

  it('keeps the note while the server does not answer', async () => {
    cookies = `${WHO_COOKIE}=a1.K7QF.ann%40example.com`;
    server.session = ['offline', [200, { accountId: 'a1' }]];
    // Without the second run of StrictMode, which would take the second answer.
    render(page());
    await screen.findByText(/not available right now/);
    expect(cookies).not.toBe('');
    await press('Try again');
    await screen.findByText('Google account: ann@example.com');
    expect(screen.queryByRole('note')).toBeNull();
    expect(cookies).toBe('');
  });
});

describe('signed in', () => {
  it('shows the email, and keeps it when the server does not answer', async () => {
    signedIn();
    server.session = ['offline'];
    show();
    await screen.findByRole('note');
    expect(screen.getByText('Google account: ann@example.com')).toBeTruthy();
    expect(stored(ACCOUNT_KEY)).not.toBeNull();
  });

  it('does without an email it does not know, and never shows another account’s', async () => {
    signedIn('ann@example.com', 'a1');
    server.session = [[200, { accountId: 'a2' }]];
    show();
    await waitFor(() => expect(stored(ACCOUNT_KEY)).toEqual({ accountId: 'a2', email: null }));
    expect(screen.queryByText(/Google account:/)).toBeNull();
    expect(heading().textContent).toBe('You are signed in');
  });

  it('follows the server when it says signed out', async () => {
    signedIn();
    server.session = [[200, { accountId: null }]];
    show();
    await screen.findByRole('button', { name: 'Sign in with Google' });
    expect(stored(ACCOUNT_KEY)).toBeNull();
  });

  it.each([
    ['Sign out', { accountId: 'a1' }, /^You are signed out\. /],
    ['Sign out on all devices', { accountId: 'a1', everywhere: true }, /on all devices/],
  ])('%s', async (name, body, message) => {
    signedIn();
    server['sign-out'] = [[200, { accountId: null }]];
    show();
    await press(name);
    expect(posts()).toEqual([{ path: 'sign-out', method: 'POST', body }]);
    expect(note().textContent).toMatch(message);
    expect(button('Sign in with Google')).toBeTruthy();
    expect(stored(ACCOUNT_KEY)).toBeNull();
  });

  it('signs no other account out than the one shown, and then shows who it is', async () => {
    signedIn();
    server.session = [
      [200, { accountId: 'a1' }],
      [200, { accountId: 'a1' }],
      [200, { accountId: 'a2' }],
    ];
    server['sign-out'] = [[409, { error: 'another-account' }]];
    show();
    await waitFor(() => expect(asked).toHaveLength(2));
    await press('Sign out');
    expect(note().textContent).toMatch(/not signed out: .* another account/);
    expect(stored(ACCOUNT_KEY)).toEqual({ accountId: 'a2', email: null });
  });

  it('does not claim the other devices when this one was signed out already', async () => {
    signedIn();
    server['sign-out'] = [[401, { error: 'signed-out' }]];
    show();
    await press('Sign out on all devices');
    expect(note().textContent).toMatch(/your other devices were not/);
    expect(button('Sign in with Google')).toBeTruthy();
    expect(stored(ACCOUNT_KEY)).toBeNull();
  });

  it('stays signed in when signing out fails', async () => {
    signedIn();
    server['sign-out'] = [[503, { error: 'unavailable' }]];
    show();
    await press('Sign out');
    expect(note().textContent).toMatch(/not available/);
    expect(button('Sign out')).toBeTruthy();
    expect(stored(ACCOUNT_KEY)).not.toBeNull();
  });
});

describe('what another tab or device changes', () => {
  const changed = async (value: object | null) => {
    if (value === null) localStorage.removeItem(ACCOUNT_KEY);
    else localStorage.setItem(ACCOUNT_KEY, JSON.stringify(value));
    await act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: ACCOUNT_KEY }));
      return Promise.resolve();
    });
  };

  it('shows the account that another tab signed in, and closes the open question', async () => {
    signedIn();
    show();
    await press('Delete account');
    server.session = [[200, { accountId: 'a2' }]];
    await changed({ accountId: 'a2', email: 'bob@example.com' });
    await screen.findByText('Google account: bob@example.com');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(posts()).toEqual([]);
  });

  it('follows another tab that signed out, also while the server does not answer', async () => {
    signedIn();
    show();
    await waitFor(() => expect(asked.length).toBeGreaterThan(0));
    button('Sign out').focus();
    server.session = ['offline'];
    await changed(null);
    expect(heading().textContent).toBe('You are not signed in');
    expect(document.activeElement).toBe(heading());
  });

  it('asks again each time the page is seen', async () => {
    signedIn();
    show();
    await waitFor(() => expect(asked).toHaveLength(2));
    server.session = [[200, { accountId: null }]];
    await act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      return Promise.resolve();
    });
    await screen.findByRole('button', { name: 'Sign in with Google' });
    expect(stored(ACCOUNT_KEY)).toBeNull();
  });
});

describe('the heading of each view', () => {
  it('has a text and takes the focus, also while signed out', async () => {
    waiting();
    show();
    await press('Cancel');
    expect(heading().textContent).toBe('You are not signed in');
    expect(document.activeElement).toBe(heading());
  });

  it('has them while the session is checked after the return', () => {
    cookies = `${WHO_COOKIE}=a1.K7QF.ann%40example.com`;
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    show();
    expect(heading().textContent).toBe('Checking whether you are signed in…');
    expect(document.activeElement).toBe(heading());
  });
});

describe('deleting the account', () => {
  const remove = async (reply: Reply) => {
    signedIn();
    server['delete-account'] = [reply];
    show();
    await press('Delete account');
    const dialog = screen.getByRole('dialog', { name: 'Delete the account?' });
    expect(dialog.textContent).toMatch(/books on this device stay/);
    expect(dialog.textContent).toMatch('ann@example.com');
    expect(posts()).toEqual([]);
    await click(screen.getAllByRole('button', { name: 'Delete account' }).at(-1)!);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  };

  it('asks first, and Cancel deletes nothing', async () => {
    signedIn();
    show();
    await press('Delete account');
    await press('Cancel');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(posts()).toEqual([]);
  });

  it('signs out and says that the books stay', async () => {
    await remove([200, { accountId: null }]);
    expect(posts()).toEqual([
      { path: 'delete-account', method: 'POST', body: { accountId: 'a1' } },
    ]);
    expect(note().textContent).toMatch(/has been deleted/);
    expect(stored(ACCOUNT_KEY)).toBeNull();
  });

  it('claims neither way when it finds the reader signed out: the answer may have been lost', async () => {
    await remove([401, { error: 'signed-out' }]);
    expect(note().textContent).toMatch(/could not be confirmed/);
    expect(note().textContent).not.toMatch(/nothing was deleted/i);
    expect(button('Sign in with Google')).toBeTruthy();
  });

  it('needs a fresh sign-in, and takes the code for it while signed in', async () => {
    server.start = [[200, { url: 'https://accounts.google.com/x', mark: 'K7QF' }]];
    await remove([403, { error: 'sign-in-again' }]);
    expect(note().textContent).toMatch(/more than 10 minutes old/);
    expect(stored(ACCOUNT_KEY)).not.toBeNull();
    await press('Sign in again');
    expect(go).toHaveBeenCalled();
    await waitFor(() => expect(heading().textContent).toBe('Waiting for the code'), {
      timeout: 3000,
    });
    await press('Cancel');
    expect(heading().textContent).toBe('You are signed in');
  });

  it('deletes no other account than the one shown, and then shows who it is', async () => {
    signedIn();
    server.session = [
      [200, { accountId: 'a1' }],
      [200, { accountId: 'a1' }],
      [200, { accountId: 'a2' }],
    ];
    server['delete-account'] = [[409, { error: 'another-account' }]];
    show();
    await waitFor(() => expect(asked).toHaveLength(2));
    await press('Delete account');
    await click(screen.getAllByRole('button', { name: 'Delete account' }).at(-1)!);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(note().textContent).toMatch(/signed in to another account/);
    expect(stored(ACCOUNT_KEY)).toEqual({ accountId: 'a2', email: null });
    expect(screen.queryByText(/Google account:/)).toBeNull();
  });

  it('closes the question when somebody else is shown meanwhile', async () => {
    signedIn();
    let answer = () => {};
    const late = new Promise<void>((resolve) => (answer = resolve));
    server.session = [[200, { accountId: 'a2' }]];
    const fetch = globalThis.fetch;
    vi.stubGlobal('fetch', async (address: string, init?: RequestInit) => {
      await late;
      return fetch(address, init);
    });
    show();
    await press('Delete account');
    expect(screen.getByRole('dialog').textContent).toMatch('ann@example.com');
    await act(async () => {
      answer();
      await late;
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(posts()).toEqual([]);
  });

  it('keeps the account when the server does not answer', async () => {
    await remove('offline');
    expect(note().textContent).toMatch(/not available/);
    expect(stored(ACCOUNT_KEY)).not.toBeNull();
  });
});
