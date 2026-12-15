// Draws EAN-13 barcodes as raw RGBA pixels, so decoder tests need no image files or dependencies.
const L = [
  '0001101',
  '0011001',
  '0010011',
  '0111101',
  '0100011',
  '0110001',
  '0101111',
  '0111011',
  '0110111',
  '0001011',
];
const G = [
  '0100111',
  '0110011',
  '0011011',
  '0100001',
  '0011101',
  '0111001',
  '0000101',
  '0010001',
  '0001001',
  '0010111',
];
const R = [
  '1110010',
  '1100110',
  '1101100',
  '1000010',
  '1011100',
  '1001110',
  '1010000',
  '1000100',
  '1001000',
  '1110100',
];
// Which of the first six digits use the G table, selected by the leading digit.
const PARITY = [
  'LLLLLL',
  'LLGLGG',
  'LLGGLG',
  'LLGGGL',
  'LGLLGG',
  'LGGLLG',
  'LGGGLL',
  'LGLGLG',
  'LGLGGL',
  'LGGLGL',
];

export interface RawImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** The 95 modules (1 = bar) of an EAN-13 code, check digit not verified. */
export function ean13Modules(digits: string): number[] {
  if (!/^\d{13}$/.test(digits)) throw new Error('EAN-13 needs 13 digits');
  const d = [...digits].map(Number);
  const parity = PARITY[d[0] as number] as string;
  let bits = '101';
  for (let i = 0; i < 6; i++) {
    const table = parity[i] === 'L' ? L : G;
    bits += table[d[i + 1] as number];
  }
  bits += '01010';
  for (let i = 7; i < 13; i++) bits += R[d[i] as number];
  bits += '101';
  return [...bits].map(Number);
}

export interface BarcodeStyle {
  /** Pixels per module. */
  moduleWidth: number;
  /** Bar height in pixels. */
  barHeight: number;
  /** Gray levels 0-255 of bars and background. */
  dark: number;
  light: number;
  /** Blank modules left and right of the code. */
  quietModules?: number;
}

export function drawEan13(digits: string, style: BarcodeStyle): RawImage {
  const modules = ean13Modules(digits);
  const quiet = style.quietModules ?? 10;
  const width = (modules.length + 2 * quiet) * style.moduleWidth;
  const height = style.barHeight + 2 * style.moduleWidth * 4;
  const data = new Uint8ClampedArray(width * height * 4);
  const top = style.moduleWidth * 4;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const m = Math.floor(x / style.moduleWidth) - quiet;
      const isBar = y >= top && y < top + style.barHeight && modules[m] === 1;
      const v = isBar ? style.dark : style.light;
      const o = (y * width + x) * 4;
      data[o] = data[o + 1] = data[o + 2] = v;
      data[o + 3] = 255;
    }
  }
  return { width, height, data };
}

/** The still images used by the decoder tests. */
export const STILL_STYLES = {
  normal: { moduleWidth: 3, barHeight: 90, dark: 0, light: 255 },
  small: { moduleWidth: 1, barHeight: 40, dark: 0, light: 255 },
  dim: { moduleWidth: 3, barHeight: 90, dark: 110, light: 170 },
} satisfies Record<string, BarcodeStyle>;
