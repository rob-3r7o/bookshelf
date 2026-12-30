// The choices kept on the device, the addresses of the web's picture searches and "Paste cover"
// (plans/phase-11.md, decisions 5 to 7).
import { describe, expect, it, vi } from 'vitest';
import { readClipboardCover } from '../../../src/logic/covers/clipboard-cover';
import { createCoverSearchPrefs } from '../../../src/logic/covers/cover-search-prefs';
import { webSearchUrl } from '../../../src/logic/covers/web-search';
import { prefKey, SettingsBackup, type PrefStorage } from '../../../src/logic/persist';
import { decode, digest, fakeFetch, MARK, picture, status, until } from './helpers';

function storage(initial?: string): PrefStorage & { values: Map<string, string> } {
  const values = new Map(initial === undefined ? [] : [[prefKey('CoverSearch'), initial]]);
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
  };
}

describe('cover search preferences', () => {
  it('start with nothing agreed to, DuckDuckGo and no shops for missing covers', () => {
    expect(createCoverSearchPrefs({ storage: storage() }).getState()).toMatchObject({
      noticeSeen: false,
      engine: 'duckduckgo',
      shopsForMissing: false,
    });
  });

  it('are kept on the device', () => {
    const kept = storage();
    const first = createCoverSearchPrefs({ storage: kept }).getState();
    first.setNoticeSeen(true);
    first.setEngine('bing');
    first.setShopsForMissing(true);
    expect(createCoverSearchPrefs({ storage: kept }).getState()).toMatchObject({
      noticeSeen: true,
      engine: 'bing',
      shopsForMissing: true,
    });
  });

  it.each(['{', '[]', '{"noticeSeen":"yes","engine":"ask","shopsForMissing":1}'])(
    'agree to nothing for %s',
    (stored) => {
      const prefs = createCoverSearchPrefs({ storage: storage(stored), warn: () => undefined });
      expect(prefs.getState()).toMatchObject({
        noticeSeen: false,
        engine: 'duckduckgo',
        shopsForMissing: false,
      });
    },
  );

  it('are not part of a backup, and a restore leaves them', () => {
    const backup = new SettingsBackup();
    const prefs = createCoverSearchPrefs({ backup, storage: storage() });
    prefs.getState().setShopsForMissing(true);
    expect(backup.toJson()).toEqual({});
    backup.replace({ CoverSearch: { shopsForMissing: false } });
    expect(prefs.getState().shopsForMissing).toBe(true);
  });
});

describe('webSearchUrl', () => {
  it.each([
    ['duckduckgo', 'https://duckduckgo.com/?iax=images&ia=images&q='],
    ['google', 'https://www.google.com/search?tbm=isch&q='],
    ['bing', 'https://www.bing.com/images/search?q='],
  ] as const)("opens %s's picture search with the words, encoded", (engine, start) => {
    expect(webSearchUrl(engine, 'Tom & Jerry #1? book cover')).toBe(
      `${start}Tom+%26+Jerry+%231%3F+book+cover`,
    );
  });

  it('does not throw on half a character', () => {
    expect(() => webSearchUrl('bing', 'a\ud800')).not.toThrow();
  });
});

/** A clipboard holding these items: each a map from type to text or bytes. */
const clipboard = (...items: Record<string, string>[]) => ({
  read: vi.fn(() =>
    Promise.resolve(
      items.map((item) => ({
        types: Object.keys(item),
        getType: (type: string) => Promise.resolve(new Blob([item[type]!], { type })),
      })) as unknown as ClipboardItems,
    ),
  ),
});
const ADDRESS = 'https://pictures.example/cover.jpg';
const OWN = 'https://openlibrary.org/images/cover.jpg';

describe('readClipboardCover', () => {
  it('reads in the very first step, inside the click', () => {
    const fake = { read: vi.fn(() => new Promise<ClipboardItems>(() => {})) };
    void readClipboardCover({ clipboard: fake });
    expect(fake.read).toHaveBeenCalledOnce();
  });

  it('takes the picture, also with text beside it, and asks nothing', async () => {
    const net = fakeFetch();
    const fake = clipboard({ 'text/plain': ADDRESS }, { 'text/html': '<img>', 'image/png': 'x' });
    const result = await readClipboardCover({ clipboard: fake, fetch: net.fetch });
    expect(result.kind === 'image' && result.blob.type).toBe('image/png');
    expect(net.urls()).toEqual([]);
  });

  it.each([ADDRESS, OWN])('fetches %s without referrer and cookies', async (address) => {
    const net = fakeFetch({ [address]: () => picture(1) });
    const fake = clipboard({ 'text/plain': `  ${address}\n` });
    const result = await readClipboardCover({ clipboard: fake, fetch: net.fetch, decode });
    expect(result.kind === 'image' && result.blob.size).toBe(1000);
    expect(net.asked[0]!.init).toMatchObject({
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
  });

  it.each([
    ['the site does not allow it', () => 'offline' as const],
    ['there is nothing there', () => status(404)],
    ['it is a page', () => new Response('<html>'.repeat(200))],
    ['the picture is too small', () => picture(1, 50, 80)],
    ['it is a placeholder', () => picture(MARK.penguinPlaceholder)],
  ])('says "address" when %s', async (_, route) => {
    const net = fakeFetch({ [ADDRESS]: route });
    const fake = clipboard({ 'text/plain': ADDRESS });
    const result = await readClipboardCover({ clipboard: fake, fetch: net.fetch, decode, digest });
    expect(result).toEqual({ kind: 'none', why: 'address' });
    expect(net.urls()).toEqual([ADDRESS]);
  });

  it('asks nothing for an address that is not https, or for other text', async () => {
    const net = fakeFetch();
    const read = (words: string) =>
      readClipboardCover({ clipboard: clipboard({ 'text/plain': words }), fetch: net.fetch });
    expect(await read('http://pictures.example/a.jpg')).toEqual({ kind: 'none', why: 'address' });
    for (const words of ['Dune', `see ${ADDRESS}`, 'file:///etc/passwd', 'data:image/png,x', ''])
      expect(await read(words), words).toEqual({ kind: 'none', why: 'empty' });
    expect(net.urls()).toEqual([]);
  });

  it('stops the download of an address when told', async () => {
    const net = fakeFetch({ [ADDRESS]: () => 'hang' });
    const stop = new AbortController();
    const result = readClipboardCover({
      clipboard: clipboard({ 'text/plain': ADDRESS }),
      fetch: net.fetch,
      signal: stop.signal,
    });
    await until(() => expect(net.asked).toHaveLength(1));
    stop.abort();
    await result;
    expect(net.asked[0]!.signal.aborted).toBe(true);
  });

  it('says why there is nothing', async () => {
    const refusing = (name: string) => ({
      read: () => Promise.reject<ClipboardItems>(new DOMException('no', name)),
    });
    const why = async (fake: { read(): Promise<ClipboardItems> } | null) =>
      readClipboardCover({ clipboard: fake });
    expect(await why(null)).toEqual({ kind: 'none', why: 'unsupported' });
    expect(await why({} as never)).toEqual({ kind: 'none', why: 'unsupported' });
    expect(await why(clipboard())).toEqual({ kind: 'none', why: 'empty' });
    expect(await why(refusing('NotAllowedError'))).toEqual({ kind: 'none', why: 'refused' });
    expect(await why(refusing('DataError'))).toEqual({ kind: 'none', why: 'empty' });
    expect(
      await why({
        read: () => {
          throw new DOMException('no', 'SecurityError');
        },
      }),
    ).toEqual({ kind: 'none', why: 'refused' });
  });
});
