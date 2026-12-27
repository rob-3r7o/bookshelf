// Part of the service worker: what Android's "Share" sends to Bookshelf (plans/phase-11.md decision 9).
// A picture can only be shared by POST, which the host does not take; it never gets there, online or
// offline. The picture is stored first, then the reader is sent to the page that asks which book it
// is for (ui/share-cover-screen); without a picture, the words go to the search as they always did.
//
// A plain script outside the bundle: the build puts it into the generated worker, with its content's
// hash in its name (scripts/share-target.ts). The database is that of resources/temp-store.ts, so name,
// version and stores have to be the same there (tests/service-worker).
/* global self, indexedDB, Response, URL, URLSearchParams, Blob, console, crypto, setTimeout, clearTimeout */
(() => {
  const DB = 'bookshelf-temp';
  const VERSION = 1;
  const MAX_BYTES = 15 * 1024 * 1024;
  const MAX_TEXT = 2000;
  /** The reader is waiting: better an answer that it did not work. */
  const MAX_WAIT_MS = 20_000;

  /** Resolves once the picture is really on the disk. */
  function store(picture) {
    return new Promise((resolve, reject) => {
      const opening = indexedDB.open(DB, VERSION);
      opening.onupgradeneeded = () => {
        const db = opening.result;
        const has = (name) => db.objectStoreNames.contains(name);
        if (!has('forms')) db.createObjectStore('forms');
        if (!has('shared')) db.createObjectStore('shared', { keyPath: 'token' });
      };
      opening.onerror = () => reject(opening.error);
      opening.onsuccess = () => {
        const db = opening.result;
        // A newer version of the app must not have to wait for this one.
        db.onversionchange = () => db.close();
        try {
          const transaction = db.transaction('shared', 'readwrite');
          transaction.oncomplete = () => resolve();
          transaction.onabort = () => reject(transaction.error ?? new Error('Nothing was written'));
          transaction.objectStore('shared').put(picture);
        } catch (error) {
          reject(error);
        }
        db.close(); // takes effect when the transaction has ended
      };
    });
  }

  function inTime(work) {
    let timer;
    const late = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('The storage does not answer')), MAX_WAIT_MS);
    });
    return Promise.race([work, late]).finally(() => clearTimeout(timer));
  }

  /** The page that goes on with what was shared. */
  async function pageFor(request) {
    try {
      const form = await request.formData();
      const picture = form
        .getAll('files')
        .find(
          (file) => typeof file !== 'string' && file.type.startsWith('image/') && file.size > 0,
        );
      if (picture) {
        if (picture.size > MAX_BYTES) return '/add/share-cover?error=size';
        const token = crypto.randomUUID();
        // The bytes themselves: what was shared may be gone when the page reads it.
        const blob = new Blob([await picture.arrayBuffer()], { type: picture.type });
        await inTime(store({ token, receivedAt: Date.now(), blob }));
        return `/add/share-cover?token=${token}`;
      }
      const words = new URLSearchParams();
      for (const name of ['title', 'text', 'url']) {
        const value = form.get(name);
        if (typeof value === 'string' && value !== '') words.set(name, value.slice(0, MAX_TEXT));
      }
      return `/add/share?${words}`;
    } catch (error) {
      console.error('What was shared could not be stored', error);
      return '/add/share-cover?error=storage';
    }
  }

  self.addEventListener('fetch', (event) => {
    const { request } = event;
    const { origin, pathname } = new URL(request.url);
    if (request.method !== 'POST' || origin !== self.location.origin || pathname !== '/add/share')
      return;
    // 303: the browser asks for the page with GET, so that a reload does not share again.
    event.respondWith(
      pageFor(request).then((page) => Response.redirect(new URL(page, origin).href, 303)),
    );
  });
})();
