// Persistence for UI preferences (plans/phase-2.md contract 5), replacing hydrated_bloc.
// Values are stored as the Dart store's own toJson shape under a versioned key; anything that
// fails to load gives the store's defaults (hydrated_bloc falls back to the initial state when
// fromJson throws). Unlike in Openreads, those registered with a `SettingsBackup` go into backups.

export interface PrefStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** One store's preferences as a backup keeps them, in the store's own JSON shape. */
export interface BackedUpPref {
  toJson(): unknown;
  /** Shows and stores these values. False, or a throw, when it cannot accept them. */
  replace(json: unknown): boolean;
}

/** The settings that go into a backup (P6-3), by the name of their store. */
export class SettingsBackup {
  private readonly prefs = new Map<string, BackedUpPref>();

  /** The first store of a name stays: React's StrictMode creates every store twice, and keeps it. */
  register(name: string, pref: BackedUpPref): void {
    if (!this.prefs.has(name)) this.prefs.set(name, pref);
  }

  toJson(): Record<string, unknown> {
    return Object.fromEntries([...this.prefs].map(([name, pref]) => [name, pref.toJson()]));
  }

  /** Settings the backup lacks, or that are not valid, stay as they are. Returns how many changed hands. */
  replace(json: Readonly<Record<string, unknown>>): number {
    let replaced = 0;
    for (const [name, pref] of this.prefs) {
      if (!Object.hasOwn(json, name)) continue;
      try {
        if (pref.replace(json[name])) replaced++;
        else console.warn(`${name}: the settings in the backup are not valid`);
      } catch (e) {
        console.warn(`${name}: the settings in the backup are not valid`, e);
      }
    }
    return replaced;
  }
}

export interface PrefOptions {
  /** Where the store's preferences are registered to be part of backups. */
  backup?: SettingsBackup | undefined;
  /** Defaults to `localStorage` when available; `null` keeps everything in memory. */
  storage?: PrefStorage | null;
  /** Receives load/write problems (default: console.warn). Each store warns at most once. */
  warn?: (message: string, error?: unknown) => void;
}

export const PREF_VERSION = 1;
export const prefKey = (dartStoreName: string) =>
  `bookshelf:pref:v${PREF_VERSION}:${dartStoreName}`;

function defaultStorage(): PrefStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null; // access itself can throw (blocked storage)
  }
}

/**
 * Load/save helper used by every preference store. `fromJson` returns null (or throws) for data
 * it can't accept; the store then starts from its defaults.
 */
export function prefPersistence<T>(
  dartStoreName: string,
  codec: { fromJson(json: unknown): T | null; toJson(value: T): unknown },
  opts: PrefOptions = {},
): {
  load(): T | null;
  save(value: T): void;
  /** Makes the preferences part of backups: `get` for a backup, `set` to show restored ones. */
  backUp(get: () => T, set: (value: T) => void): void;
} {
  let storage = opts.storage === undefined ? defaultStorage() : opts.storage;
  const warn = opts.warn ?? ((m: string, e?: unknown) => console.warn(m, e));
  const key = prefKey(dartStoreName);
  let warned = false;
  const warnOnce = (message: string, e?: unknown) => {
    if (warned) return;
    warned = true;
    warn(`${dartStoreName}: ${message}`, e);
  };
  if (!storage) {
    warnOnce('preferences cannot be stored in this browser; they last until the page is closed');
  }
  const save = (value: T) => {
    if (!storage) return;
    try {
      storage.setItem(key, JSON.stringify(codec.toJson(value)));
    } catch (e) {
      // Memory only for the rest of the session (contract 5): no half-persisted state.
      storage = null;
      warnOnce('could not save preferences; they last until the page is closed', e);
    }
  };
  return {
    load() {
      if (!storage) return null;
      let raw: string | null;
      try {
        raw = storage.getItem(key);
      } catch (e) {
        // Unreadable storage: memory only for the session, so a later recovery can't overwrite
        // preferences we never read.
        storage = null;
        warnOnce('preferences unavailable, using defaults', e);
        return null;
      }
      if (raw === null) return null;
      try {
        const value = codec.fromJson(JSON.parse(raw));
        if (value === null) warnOnce('stored preferences were not valid, using defaults');
        return value;
      } catch (e) {
        warnOnce('stored preferences were not readable, using defaults', e);
        return null;
      }
    },
    save,
    backUp(get, set) {
      opts.backup?.register(dartStoreName, {
        toJson: () => codec.toJson(get()),
        replace(json) {
          const value = codec.fromJson(json);
          if (value === null) return false;
          set(value);
          // What the store made of it: some leave a part out.
          save(get());
          return true;
        },
      });
    },
  };
}

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** What `localStorage` has under this name; null also when the browser refuses to say. */
export function readRecord(key: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return isRecord(value) ? value : null;
  } catch {
    return null;
  }
}

/** Dart `json['k'] as bool? ?? fallback`: absent/null → fallback, wrong type → throw. */
export function optBool(json: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const v = json[key];
  if (v === undefined || v === null) return fallback;
  if (typeof v !== 'boolean') throw new Error(`${key} is not a bool`);
  return v;
}
