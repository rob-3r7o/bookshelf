// Colours derived from the user's accent colour. Openreads uses Flutter's `ColorScheme.fromSeed`
// (Material's HCT colour space); this is a small replacement in OKLCH, so shades differ slightly
// (plans/phase-5a.md, decision 5). As in Material, a "tone" is the CIE lightness L* (0 black,
// 100 white). WCAG contrast depends only on luminance, and L* fixes the luminance, so the contrast
// between two tones is the same for every accent colour.

/** 0xRRGGBB. */
export type Rgb = number;

interface Accent {
  hue: number;
  chroma: number;
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const channels = (rgb: Rgb) => [(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255] as const;

/** WCAG relative luminance, 0..1. */
export function luminance(rgb: Rgb): number {
  const [r, g, b] = channels(rgb).map((c) => toLinear(c / 255)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1..21. */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Hue (radians) and chroma of a colour in OKLCH. */
export function accentOf(rgb: Rgb): Accent {
  const [r, g, b] = channels(rgb).map((c) => toLinear(c / 255)) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { hue: Math.atan2(B, A), chroma: Math.hypot(A, B) };
}

/** Linear sRGB of an OKLCH colour; channels outside 0..1 are out of the sRGB gamut. */
function linearRgb(L: number, chroma: number, hue: number): [number, number, number] {
  const a = chroma * Math.cos(hue);
  const b = chroma * Math.sin(hue);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const inGamut = (c: readonly number[]) => c.every((v) => v >= -1e-6 && v <= 1 + 1e-6);

/** The colour of that lightness and hue with as much of `chroma` as sRGB can show. */
function clampToGamut(L: number, { hue, chroma }: Accent): [number, number, number] {
  const wanted = linearRgb(L, chroma, hue);
  if (inGamut(wanted)) return wanted;
  let lo = 0;
  let hi = chroma;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(linearRgb(L, mid, hue))) lo = mid;
    else hi = mid;
  }
  return linearRgb(L, lo, hue);
}

/** The accent's hue at a tone (L*, 0..100), with at most the given chroma. */
export function toneOf(accent: Accent, tone: number): Rgb {
  if (tone <= 0) return 0x000000;
  if (tone >= 100) return 0xffffff;
  const target = tone > 8 ? ((tone + 16) / 116) ** 3 : tone / 903.3;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    const [r, g, b] = clampToGamut(mid, accent);
    if (0.2126 * r + 0.7152 * g + 0.0722 * b < target) lo = mid;
    else hi = mid;
  }
  const [r, g, b] = clampToGamut((lo + hi) / 2, accent).map((c) =>
    Math.round(255 * fromLinear(Math.min(1, Math.max(0, c)))),
  ) as [number, number, number];
  return (r << 16) | (g << 8) | b;
}

export const toHex = (rgb: Rgb): string => `#${rgb.toString(16).padStart(6, '0').toUpperCase()}`;

export interface SchemeColors {
  primary: string;
  onPrimary: string;
  secondary: string;
  onSecondary: string;
  /** Selected rows and the selection bar, under normal text. */
  secondaryContainer: string;
  page: string;
  paper: string;
  text: string;
  textSecondary: string;
  divider: string;
}

/** Light and dark colours for an accent colour, at Material 3's tones. */
export function schemesFromAccent(rgb: Rgb): { light: SchemeColors; dark: SchemeColors } {
  const accent = accentOf(rgb);
  const muted: Accent = { hue: accent.hue, chroma: Math.min(accent.chroma / 3, 0.05) };
  const neutral: Accent = { hue: accent.hue, chroma: Math.min(accent.chroma / 12, 0.012) };
  const p = (tone: number) => toHex(toneOf(accent, tone));
  const s = (tone: number) => toHex(toneOf(muted, tone));
  const n = (tone: number) => toHex(toneOf(neutral, tone));
  return {
    light: {
      primary: p(40),
      onPrimary: p(100),
      secondary: s(40),
      onSecondary: s(100),
      secondaryContainer: s(90),
      page: n(98),
      paper: n(96),
      text: n(10),
      textSecondary: n(30),
      divider: n(80),
    },
    dark: {
      primary: p(80),
      onPrimary: p(20),
      secondary: s(80),
      onSecondary: s(20),
      secondaryContainer: s(30),
      page: n(6),
      paper: n(12),
      text: n(90),
      textSecondary: n(80),
      divider: n(30),
    },
  };
}
