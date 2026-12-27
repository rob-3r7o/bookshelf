// The app in a browser profile of its own that can be closed, as a phone does it with an app in the
// background, and opened again on the same storage.
import type { BrowserContext, Page } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dismissWelcome, test as base } from '../fixtures';

export interface RestartingApp {
  context: BrowserContext;
  page: Page;
  /** Closes everything without asking, and opens `path` in a new browser. */
  restart(path?: string): Promise<Page>;
}

export const test = base.extend<{ app: RestartingApp }>({
  app: async ({ playwright, browserName, baseURL, viewport, hasTouch, locale }, use) => {
    const dir = await mkdtemp(join(tmpdir(), 'bookshelf-restart-'));
    const launch = async () => {
      const options = { baseURL, viewport, hasTouch, locale };
      const context = await playwright[browserName].launchPersistentContext(dir, options);
      await dismissWelcome(context);
      return { context, page: context.pages()[0] ?? (await context.newPage()) };
    };
    const app: RestartingApp = {
      ...(await launch()),
      async restart(path = '/') {
        await app.context.close();
        Object.assign(app, await launch());
        await app.page.goto(path);
        return app.page;
      },
    };
    try {
      await use(app);
    } finally {
      await app.context.close();
      await rm(dir, { recursive: true, force: true });
    }
  },
});

/** The stored snapshot of the unfinished form, or null; `change` stores something else instead. */
export const storedForm = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Record<string, unknown> | null>((resolve, reject) => {
        const opening = indexedDB.open('bookshelf-temp');
        // Not there yet: it is the app's to make.
        opening.onupgradeneeded = () => opening.transaction!.abort();
        opening.onerror = () => resolve(null);
        opening.onsuccess = () => {
          const db = opening.result;
          const request = db.transaction('forms').objectStore('forms').get('form');
          request.onsuccess = () => {
            db.close();
            resolve((request.result as Record<string, unknown> | undefined) ?? null);
          };
          request.onerror = () => reject(new Error('The snapshot could not be read'));
        };
      }),
  );

export const changeStoredForm = (page: Page, changes: Record<string, unknown>) =>
  page.evaluate(
    (fields) =>
      new Promise<void>((resolve, reject) => {
        const opening = indexedDB.open('bookshelf-temp');
        opening.onerror = () => reject(new Error('No storage'));
        opening.onsuccess = () => {
          const db = opening.result;
          const transaction = db.transaction('forms', 'readwrite');
          const store = transaction.objectStore('forms');
          const request = store.get('form');
          request.onsuccess = () => store.put({ ...(request.result as object), ...fields }, 'form');
          transaction.oncomplete = () => {
            db.close();
            resolve();
          };
          transaction.onabort = () => reject(new Error('Not changed'));
        };
      }),
    changes,
  );
