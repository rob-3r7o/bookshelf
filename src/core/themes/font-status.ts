// What is known about each chosen font, and the door to the code that loads it. Fonts and their
// file list are a separate chunk (font-loader.ts), fetched only once a font is wanted.
import { createStore } from 'zustand/vanilla';

/**
 * `ready`: loaded and stored, so it also works offline. `online-only`: at least partly loaded, but
 * not all of it could be stored. `failed`: nothing loaded, the system font shows.
 */
export type FontStatus = 'loading' | 'ready' | 'online-only' | 'failed';

/** By `APP_FONTS` id. */
export const fontStatus = createStore<Partial<Record<string, FontStatus>>>(() => ({}));

export const isFontLoaded = (status: FontStatus | undefined) =>
  status === 'ready' || status === 'online-only';

export const loadFontCode = () => import('./font-loader');

/** Loads (or completes) a font in the background; never throws. */
export async function applyFont(id: string): Promise<void> {
  try {
    await (await loadFontCode()).ensureFont(id);
  } catch {
    fontStatus.setState({ [id]: 'failed' });
  }
}
