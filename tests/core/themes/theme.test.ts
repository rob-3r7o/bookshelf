// P5A-2: theme preferences, accent colours and the inline script of index.html.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { APP_FONTS } from '../../../src/core/themes/fonts';
import { contrastRatio, toneOf, accentOf, luminance } from '../../../src/core/themes/tonal-palette';
import {
  createThemeBloc,
  defaultThemePrefs,
  themePrefsFromJson,
  themePrefsToJson,
  type ThemePrefs,
} from '../../../src/logic/bloc/theme-bloc/theme-bloc';
import { prefKey } from '../../../src/logic/persist';
import { buildTheme, schemeColors } from '../../../src/ui/theme';

const rgb = (hex: string) => parseInt(hex.slice(1), 16);

describe('preferences', () => {
  const full: ThemePrefs = {
    themeMode: 'dark',
    primaryColor: 0x3fa796,
    fontFamily: 'PlayfairDisplay',
    amoledDark: true,
  };

  it("round-trips in Dart's JSON shape", () => {
    expect(themePrefsToJson(full)).toEqual({
      theme_state: 2,
      primary_color: 0xff3fa796,
      font_family: 'PlayfairDisplay',
      use_material_you: false,
      amoled_dark: true,
    });
    expect(themePrefsFromJson(themePrefsToJson(full))).toEqual(full);
    expect(themePrefsFromJson(themePrefsToJson(defaultThemePrefs))).toEqual(defaultThemePrefs);
  });

  it('a bad field resets only that field', () => {
    const json = themePrefsToJson(full);
    expect(themePrefsFromJson({ ...json, theme_state: 7 })).toEqual({
      ...full,
      themeMode: 'system',
    });
    for (const primary_color of [-1, 1.5, 2 ** 32, 'red', undefined, NaN])
      expect(themePrefsFromJson({ ...json, primary_color })).toEqual({
        ...full,
        primaryColor: null,
      });
    for (const font_family of ['Comic Sans', 3, null])
      expect(themePrefsFromJson({ ...json, font_family })).toEqual({ ...full, fontFamily: null });
    expect(themePrefsFromJson({ ...json, amoled_dark: 'yes' })).toEqual({
      ...full,
      amoledDark: false,
    });
    expect(themePrefsFromJson([])).toBeNull();
  });

  it('saves every change; the dark style keeps the mode and the system font survives a reload', () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
    const store = createThemeBloc({ storage, warn: vi.fn() });
    store.getState().change({ themeMode: 'light', fontFamily: 'Lora' });
    store.getState().change({ amoledDark: true });
    store.getState().change({ fontFamily: null });
    expect(createThemeBloc({ storage }).getState()).toMatchObject({
      themeMode: 'light',
      fontFamily: null,
      amoledDark: true,
    });
  });

  it('has the 15 fonts of Openreads, under their stored names', () => {
    expect(APP_FONTS.map((f) => f.id)).toEqual(
      (
        'AtkinsonHyperlegible OpenDyslexic Nunito Jost Barlow Inter Kanit Lato Lora Montserrat ' +
        'PlayfairDisplay Poppins Raleway SofiaSans Quicksand'
      ).split(' '),
    );
  });
});

describe('colours', () => {
  const seeds: (number | null)[] = [null, 0x000000, 0xffffff, 0xffff00, 0x808080];
  for (const r of [0, 51, 102, 153, 204, 255])
    for (const g of [0, 51, 102, 153, 204, 255])
      for (const b of [0, 51, 102, 153, 204, 255]) seeds.push((r << 16) | (g << 8) | b);

  it(`keeps text readable for ${seeds.length} accent colours in light, dark and AMOLED`, () => {
    const bad: string[] = [];
    for (const primaryColor of seeds)
      for (const amoledDark of [false, true]) {
        const schemes = schemeColors({ primaryColor, amoledDark });
        for (const [name, c] of Object.entries(schemes)) {
          const need = (what: string, a: string, b: string, min: number) => {
            const ratio = contrastRatio(rgb(a), rgb(b));
            if (ratio < min) bad.push(`${primaryColor?.toString(16)} ${name} ${what} ${ratio}`);
          };
          need('on primary', c.onPrimary, c.primary, 4.5);
          need('on secondary', c.onSecondary, c.secondary, 4.5);
          need('selection', c.text, c.secondaryContainer, 4.5);
          need('primary on page', c.primary, c.page, 3);
          for (const surface of [c.page, c.paper]) {
            need('text', c.text, surface, 4.5);
            need('secondary text', c.textSecondary, surface, 4.5);
          }
        }
      }
    expect(bad).toEqual([]);
  });

  it('gives a tone the luminance of its L*', () => {
    for (const seed of [0x3fa796, 0xffff00, 0x0000ff])
      for (const tone of [10, 40, 80, 98])
        expect(luminance(toneOf(accentOf(seed), tone)) / ((tone + 16) / 116) ** 3).toBeCloseTo(
          1,
          1,
        );
  });

  it('AMOLED only blackens the dark page', () => {
    const natural = schemeColors({ primaryColor: null, amoledDark: false });
    const amoled = schemeColors({ primaryColor: null, amoledDark: true });
    expect(amoled.dark.page).toBe('#000000');
    expect(amoled.dark.paper).toBe(natural.dark.paper);
    expect(amoled.light).toEqual(natural.light);
  });

  it('builds a theme with the chosen font first', () => {
    const theme = buildTheme({ primaryColor: null, fontFamily: 'SofiaSans', amoledDark: false });
    expect(theme.typography.fontFamily).toMatch(/^"Sofia Sans", Roboto/);
  });
});

describe('inline script of index.html', () => {
  const html = readFileSync('index.html', 'utf8');
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1]!;

  function run(getItem: (key: string) => string | null, systemDark: boolean) {
    const attributes: Record<string, string> = {};
    const style: Record<string, string> = {};
    const meta: Record<string, string> = {};
    runInNewContext(script, {
      localStorage: { getItem },
      matchMedia: () => ({ matches: systemDark }),
      document: {
        documentElement: { style, setAttribute: (k: string, v: string) => (attributes[k] = v) },
        querySelector: () => ({ setAttribute: (k: string, v: string) => (meta[k] = v) }),
      },
    });
    return { scheme: attributes['data-color-scheme'], style, themeColor: meta.content };
  }

  const cases: (string | null)[] = [
    null,
    'null',
    '{broken',
    '[]',
    '3',
    '"x"',
    ...[0, 1, 2, 3, '2', null].flatMap((theme_state) =>
      [true, false, 'yes', null].map((amoled_dark) => JSON.stringify({ theme_state, amoled_dark })),
    ),
  ];

  it.each([false, true])('agrees with the store (system dark: %s)', (systemDark) => {
    for (const raw of cases) {
      const asked: string[] = [];
      const got = run((key) => (asked.push(key), raw), systemDark);
      const prefs = createThemeBloc({
        storage: { getItem: () => raw, setItem: () => undefined },
        warn: () => undefined,
      }).getState();
      const scheme =
        prefs.themeMode === 'system' ? (systemDark ? 'dark' : 'light') : prefs.themeMode;
      const { page } = schemeColors(prefs)[scheme];
      expect(asked).toEqual([prefKey('ThemeBloc')]);
      expect([raw, got]).toEqual([
        raw,
        { scheme, style: { colorScheme: scheme, backgroundColor: page }, themeColor: page },
      ]);
    }
  });

  it('follows the system when storage is blocked', () => {
    const blocked = () => {
      throw new Error('SecurityError');
    };
    expect(run(blocked, true).scheme).toBe('dark');
    expect(run(blocked, false).scheme).toBe('light');
  });
});
