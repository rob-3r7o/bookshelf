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

/**
 * The stored snapshots of unfinished forms, the newest first. `changes`: the newest is stored with them
 * under the same key, or as the only one if there is none.
 */
export const storedForms = (page: Page, changes?: Record<string, unknown>) =>
  page.evaluate(
    (fields) =>
      new Promise<Record<string, unknown>[]>((resolve, reject) => {
        const opening = indexedDB.open('bookshelf-temp');
        // Not there yet: it is the app's to make.
        opening.onupgradeneeded = () => opening.transaction!.abort();
        opening.onerror = () => (fields ? reject(new Error('No storage')) : resolve([]));
        opening.onsuccess = () => {
          const db = opening.result;
          const transaction = db.transaction('forms', fields ? 'readwrite' : 'readonly');
          const store = transaction.objectStore('forms');
          const found: { key: string; form: Record<string, unknown> }[] = [];
          const keys = store.getAllKeys();
          keys.onsuccess = () => {
            const names = (keys.result as string[]).filter((key) => key.startsWith('form'));
            for (const key of names) {
              const request = store.get(key);
              request.onsuccess = () =>
                found.push({ key, form: request.result as Record<string, unknown> });
            }
            // Asked last, so it is answered last.
            store.count().onsuccess = () => {
              found.sort((a, b) => Number(b.form.openedAt) - Number(a.form.openedAt));
              const { key, form } = found[0] ?? { key: 'form', form: {} };
              if (fields) store.put({ ...form, ...fields }, key);
            };
          };
          transaction.oncomplete = () => {
            db.close();
            resolve(found.map(({ form }) => form));
          };
          transaction.onabort = () => reject(new Error('The snapshots could not be read'));
        };
      }),
    changes,
  );
export const storedForm = async (page: Page) => (await storedForms(page))[0] ?? null;
export const changeStoredForm = async (page: Page, changes: Record<string, unknown>) =>
  void (await storedForms(page, changes));
