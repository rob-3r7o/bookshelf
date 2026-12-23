import { afterEach, describe, expect, it, vi } from 'vitest';
import { setTexts, t, type Texts } from '../../src/core/i18n/en';
import { createLanguageStore } from '../../src/logic/language-store';

const KEY = 'bookshelf:pref:v1:Locale';
function memory(stored?: string) {
  const data = new Map<string, string>(stored === undefined ? [] : [[KEY, stored]]);
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}
const texts: Record<string, Texts> = {
  'en-US': {},
  'it-IT': { save: 'Salva' },
  'fr-FR': { save: 'Enregistrer' },
};
const load = (tag: string) =>
  texts[tag] ? Promise.resolve(texts[tag]) : Promise.reject(new Error('offline'));
const make = (storage: ReturnType<typeof memory>, browser: string[] = ['en-US'], loader = load) =>
  createLanguageStore({
    storage,
    warn: () => undefined,
    browserLanguages: () => browser,
    load: loader,
  });

afterEach(() => {
  setTexts('en-US', {});
  vi.restoreAllMocks();
});

describe('language store', () => {
  it('follows the browser until a language is chosen, and stores only a choice', async () => {
    const storage = memory();
    const store = make(storage, ['it-CH']);
    await store.getState().start();
    expect(store.getState()).toMatchObject({ choice: null, active: 'it-IT' });
    expect(t('save')).toBe('Salva');
    expect(storage.data.size).toBe(0);
  });

  it('keeps the choice for the next start, and can go back to the browser', async () => {
    const storage = memory();
    await make(storage).getState().choose('fr-FR');
    const next = make(storage, ['it']);
    await next.getState().start();
    expect(next.getState()).toMatchObject({ choice: 'fr-FR', active: 'fr-FR' });
    expect(await next.getState().choose(null)).toBe('done');
    expect(next.getState()).toMatchObject({ choice: null, active: 'it-IT' });
    expect(make(storage).getState().choice).toBeNull();
  });

  it.each(['{"locale":"xx"}', '{"locale":3}', 'not json', '[]'])('ignores %s', async (stored) => {
    const store = make(memory(stored));
    await store.getState().start();
    expect(store.getState()).toMatchObject({ choice: null, active: 'en-US' });
  });

  it('changes nothing when a language cannot be loaded', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const storage = memory();
    const store = make(storage);
    await store.getState().choose('it-IT');
    expect(await store.getState().choose('de-DE')).toBe('failed');
    expect(store.getState()).toMatchObject({ choice: 'it-IT', active: 'it-IT' });
    expect(t('save')).toBe('Salva');
    expect(storage.data.get(KEY)).toBe('{"locale":"it-IT"}');
  });

  it('says nothing of a failed choice that another one has replaced', async () => {
    let fail = () => undefined as void;
    const store = make(memory(), ['en-US'], (tag) =>
      tag === 'de-DE'
        ? new Promise((_, reject) => (fail = () => reject(new Error('x'))))
        : load(tag),
    );
    const german = store.getState().choose('de-DE');
    expect(await store.getState().choose('fr-FR')).toBe('done');
    fail();
    expect(await german).toBe('replaced');
  });

  it('a cancelled choice changes nothing when it arrives', async () => {
    const storage = memory();
    const store = make(storage);
    const choice = store.getState().choose('it-IT');
    store.getState().cancel();
    expect(await choice).toBe('replaced');
    expect(store.getState()).toMatchObject({ choice: null, active: 'en-US' });
    expect(storage.data.size).toBe(0);
  });

  it('a language that stalls at the start does not hold the app back, nor change it later', async () => {
    let arrive = () => undefined as void;
    const store = createLanguageStore({
      storage: memory('{"locale":"it-IT"}'),
      startMs: 10,
      load: () => new Promise((resolve) => (arrive = () => resolve(texts['it-IT']!))),
    });
    await store.getState().start();
    expect(store.getState()).toMatchObject({ active: 'en-US', choice: 'it-IT', startFailed: true });
    arrive();
    await Promise.resolve();
    expect(store.getState().active).toBe('en-US');
    expect(t('save')).toBe('Save');
  });

  it('the last of two quick choices wins, whichever loads first', async () => {
    const waiting = new Map<string, () => void>();
    const storage = memory();
    const store = make(
      storage,
      ['en-US'],
      (tag) => new Promise((resolve) => waiting.set(tag, () => resolve(texts[tag]!))),
    );
    const first = store.getState().choose('it-IT');
    const second = store.getState().choose('fr-FR');
    waiting.get('fr-FR')!();
    await second;
    waiting.get('it-IT')!();
    expect(await first).toBe('replaced');
    expect(store.getState()).toMatchObject({ choice: 'fr-FR', active: 'fr-FR' });
    expect(t('save')).toBe('Enregistrer');
    expect(storage.data.get(KEY)).toBe('{"locale":"fr-FR"}');
  });
});
