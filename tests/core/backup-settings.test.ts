// Settings in backups (P6-3).
import { unzipSync, strFromU8, strToU8, zipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { DisplayType } from '../../src/core/constants/enums/display-type';
import { RatingType } from '../../src/core/constants/enums/rating-type';
import { SortType } from '../../src/core/constants/enums/sort-type';
import { createBackup } from '../../src/core/helpers/backup/backup-export';
import { SETTINGS_FILE } from '../../src/core/helpers/backup/backup-general';
import { restoreBackup } from '../../src/core/helpers/backup/backup-import';
import { createThemeBloc, themeForBackup } from '../../src/logic/bloc/theme-bloc/theme-bloc';
import { SettingsBackup, prefKey, type PrefStorage } from '../../src/logic/persist';
import { openSafetyCopy } from '../../src/resources/safety-copy';
import { createAppStores } from '../../src/ui/app-shell/app-stores';
import { memoryLibrary } from '../helpers/library';
import { bookEntry, makeBackup } from '../helpers/synthetic-backup';

function memoryStorage(): PrefStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

async function device() {
  const lib = { ...(await memoryLibrary()), settings: new SettingsBackup() };
  const storage = memoryStorage();
  const stores = createAppStores(lib, { storage });
  const theme = createThemeBloc({ storage });
  lib.settings.register('ThemeBloc', themeForBackup(theme));
  return { lib, storage, stores, theme };
}
type Device = Awaited<ReturnType<typeof device>>;

function change({ stores, theme }: Device) {
  theme.getState().change({ themeMode: 'dark', primaryColor: 0x112233, amoledDark: true });
  stores.display.getState().setDisplayType(DisplayType.grid);
  stores.ratingType.getState().change(RatingType.number);
  stores.defaultTags.getState().updateTag('club');
  stores.listsOrder.getState().updateOrder(0, 4);
  const sort = stores.sort[BookStatus.read].getState();
  sort.changeSortType(SortType.byTitle);
  sort.changeOnlyFavourite(true);
}

afterEach(() => vi.restoreAllMocks());

describe('settings in backups', () => {
  it('come back on another device, shown at once and stored; filters do not', async () => {
    const a = await device();
    change(a);
    const { bytes } = await createBackup(a.lib);
    const b = await device();
    b.stores.sort[BookStatus.read].getState().changeTags('hidden');
    const report = await restoreBackup(b.lib, bytes);
    expect(report.settings).toBe(true);
    expect(b.theme.getState()).toMatchObject({ themeMode: 'dark', primaryColor: 0x112233 });
    expect(b.stores.display.getState().type).toBe(DisplayType.grid);
    expect(b.stores.ratingType.getState().ratingType).toBe(RatingType.number);
    expect(b.stores.defaultTags.getState().tags).toEqual(['club']);
    expect(b.stores.listsOrder.getState().order).toEqual(a.stores.listsOrder.getState().order);
    expect(b.stores.sort[BookStatus.read].getState().state).toMatchObject({
      sortType: SortType.byTitle,
      onlyFavourite: false,
      tags: null,
    });
    // As after a reload.
    const again = createAppStores(b.lib, { storage: b.storage });
    expect(again.display.getState().type).toBe(DisplayType.grid);
    expect(createThemeBloc({ storage: b.storage }).getState().themeMode).toBe('dark');
  });

  it('an Openreads backup leaves them alone, and the safety copy brings them back', async () => {
    const a = await device();
    change(a);
    const openreads = makeBackup({ books: [bookEntry(1, { has_cover: 0 })] });
    expect((await restoreBackup(a.lib, openreads)).settings).toBe(false);
    expect(a.theme.getState().themeMode).toBe('dark');

    const { bytes } = await createBackup((await device()).lib);
    await restoreBackup(a.lib, bytes);
    expect(a.theme.getState().themeMode).toBe('system');
    await restoreBackup(a.lib, (await openSafetyCopy(a.lib))!.blob);
    expect(a.theme.getState().themeMode).toBe('dark');
  });

  it('damaged or unknown settings never stop a restore', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const a = await device();
    change(a);
    const files = unzipSync((await createBackup(a.lib)).bytes);
    const withSettings = (text: string) => zipSync({ ...files, [SETTINGS_FILE]: strToU8(text) });
    const b = await device();
    for (const text of ['{', '[]', '{"settings":3}'])
      expect((await restoreBackup(b.lib, withSettings(text))).settings).toBe(false);
    const json = JSON.parse(strFromU8(files[SETTINGS_FILE]!)) as {
      settings: Record<string, unknown>;
    };
    json.settings.DisplayCubit = { display_state: 'hologram' };
    json.settings.FromTheFuture = { a: 1 };
    expect((await restoreBackup(b.lib, withSettings(JSON.stringify(json)))).settings).toBe(true);
    expect(b.stores.display.getState().type).toBe(DisplayType.list);
    expect(b.theme.getState().themeMode).toBe('dark');
    expect(b.storage.data.has(prefKey('FromTheFuture'))).toBe(false);
  });

  it('a restore that fails leaves them alone', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const a = await device();
    change(a);
    const { bytes } = await createBackup(a.lib);
    const b = await device();
    b.lib.db = { ...b.lib.db, batch: () => Promise.reject(new Error('no')) };
    await expect(restoreBackup(b.lib, bytes)).rejects.toThrow();
    expect(b.theme.getState().themeMode).toBe('system');
  });
});
