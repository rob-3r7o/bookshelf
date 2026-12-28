// Part of the service worker: what Android's "Share" sends to Bookshelf (plans/phase-11.md decision 9).
// A picture can only be shared by POST, which the host does not take; it never gets there, online or
// offline. The picture is stored first, then the reader is sent to the page that asks which book it
// is for (ui/share-cover-screen); without a picture, the words go to the search as they always did.
//
// A plain script outside the bundle: the build puts it into the generated worker, with its content's
// hash in its name (scripts/share-target.ts). The database is that of resources/temp-store.ts, so name,
// version and stores have to be the same there (tests/service-worker).
/* global self, indexedDB, Response, URL, URLSearchParams, Blob, AbortController, console, crypto, setTimeout, clearTimeout */
(() => {
  const DB = 'bookshelf-temp';
  const VERSION = 1;
  const MAX_BYTES = 15 * 1024 * 1024;
  /** Everything that is sent: of several pictures only the first is used. Any website can send here. */
  const MAX_REQUEST_BYTES = 64 * 1024 * 1024;
  const MAX_TEXT = 2000;
  /** The reader is waiting: better an answer that it did not work. */
  const MAX_INTAKE_MS = 60_000;
  const MAX_STORE_MS = 20_000;

  class TooBig extends Error {}

  /** Rejects when `work` takes longer, which then has to stop: its signal is aborted. */
  function inTime(ms, work) {
    const late = new AbortController();
    const { signal } = late;
    const timer = setTimeout(() => late.abort(new Error('It took too long')), ms);
    const given = new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason));
    });
    return Promise.race([work(signal), given]).finally(() => clearTimeout(timer));
  }

  /** The form that was sent, read no further than allowed, whatever its length is said to be. */
  async function formOf(request, signal) {
    const headers = { 'Content-Type': request.headers.get('Content-Type') ?? '' };
    let body;
    if (request.body) {
      const reader = request.body.getReader();
      const stop = () => void reader.cancel().catch(() => undefined);
      signal.addEventListener('abort', stop);
      const parts = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        signal.throwIfAborted(); // cancelled looks like the end
        if (done) break;
        size += value.byteLength;
        if (size > MAX_REQUEST_BYTES) {
          stop();
          throw new TooBig();
        }
        parts.push(value);
      }
      body = new Blob(parts);
    } else {
      // Firefox does not give the stream. It has no "Share" either: this is only for a form of a page.
      body = await request.blob();
      if (body.size > MAX_REQUEST_BYTES) throw new TooBig();
    }
    return new Response(body, { headers }).formData();
  }

  /** Resolves once the picture is really on the disk; after an abort, nothing is written. */
  function store(picture, signal) {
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
        if (signal.aborted) return db.close(); // the reader was told that it did not work
        try {
          const transaction = db.transaction('shared', 'readwrite');
          transaction.oncomplete = () => resolve();
          transaction.onabort = () => reject(transaction.error ?? new Error('Nothing was written'));
          transaction.objectStore('shared').put(picture);
          signal.addEventListener('abort', () => transaction.abort());
        } catch (error) {
          reject(error);
        }
        db.close(); // takes effect when the transaction has ended
      };
    });
  }

  /** The page that goes on with what was shared. */
  async function pageFor(request) {
    try {
      const form = await inTime(MAX_INTAKE_MS, (signal) => formOf(request, signal));
      const picture = form
        .getAll('files')
        .find(
          (file) => typeof file !== 'string' && file.type.startsWith('image/') && file.size > 0,
        );
      if (picture) {
        if (picture.size > MAX_BYTES) throw new TooBig();
        const token = crypto.randomUUID();
        // The bytes themselves: what was shared may be gone when the page reads it.
        const blob = new Blob([await picture.arrayBuffer()], { type: picture.type });
        const record = { token, receivedAt: Date.now(), blob };
        await inTime(MAX_STORE_MS, (signal) => store(record, signal));
        return `/add/share-cover?token=${token}`;
      }
      const words = new URLSearchParams();
      for (const name of ['title', 'text', 'url']) {
        const value = form.get(name);
        if (typeof value === 'string' && value !== '') words.set(name, value.slice(0, MAX_TEXT));
      }
      return `/add/share?${words}`;
    } catch (error) {
      if (error instanceof TooBig) return '/add/share-cover?error=size';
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
