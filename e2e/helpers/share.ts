// Android's "Share" for a page under test: what the system does with the manifest's `share_target`.
import { expect, type Page } from '@playwright/test';

export interface Shared {
  /** Pictures, or other files. */
  files?: { type: string; bytes: Buffer }[];
  /** More bytes than a test wants to send around: a file of this size. */
  size?: number;
  words?: Record<string, string>;
}

/** The page is one that the service worker answers for. */
export async function underWorker(page: Page): Promise<void> {
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

/** Leaves the page for `/add/share` with a multipart POST, and waits for where that leads. */
export async function share(page: Page, { files = [], size, words = {} }: Shared): Promise<void> {
  const gone = page.waitForEvent('framenavigated');
  await page.evaluate(
    ({ files, size, words }) => {
      const form = document.createElement('form');
      Object.assign(form, { method: 'post', enctype: 'multipart/form-data', action: '/add/share' });
      for (const [name, value] of Object.entries(words)) {
        const field = document.createElement('textarea'); // keeps its lines
        Object.assign(field, { name, value });
        form.append(field);
      }
      const data = new DataTransfer();
      for (const { type, text } of files) {
        const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
        data.items.add(new File([bytes], 'shared', { type }));
      }
      if (size !== undefined)
        data.items.add(new File([new Uint8Array(size)], 'shared', { type: 'image/png' }));
      const field = document.createElement('input');
      Object.assign(field, { type: 'file', name: 'files', multiple: true, files: data.files });
      form.append(field);
      document.body.append(form);
      form.submit();
    },
    {
      files: files.map(({ type, bytes }) => ({ type, text: bytes.toString('base64') })),
      size,
      words,
    },
  );
  await gone;
  await expect(page).not.toHaveURL(/\/add\/share(\?|$)/);
}

/** The tokens of the shared pictures that are stored. `change` is stored for all of them. */
export const sharedPictures = (page: Page, change: Record<string, unknown> = {}) =>
  page.evaluate(
    (changes) =>
      new Promise<string[]>((resolve, reject) => {
        const opening = indexedDB.open('bookshelf-temp');
        // Not there yet: it is the app's to make.
        opening.onupgradeneeded = () => opening.transaction!.abort();
        opening.onerror = () => resolve([]);
        opening.onsuccess = () => {
          const db = opening.result;
          const transaction = db.transaction('shared', 'readwrite');
          const store = transaction.objectStore('shared');
          const all = store.getAll();
          let tokens: string[] = [];
          all.onsuccess = () => {
            const pictures = all.result as { token: string }[];
            tokens = pictures.map(({ token }) => token);
            if (Object.keys(changes).length > 0)
              for (const picture of pictures) store.put({ ...picture, ...changes });
          };
          transaction.oncomplete = () => {
            db.close();
            resolve(tokens);
          };
          transaction.onabort = () => reject(new Error('Not read'));
        };
      }),
    change,
  );
