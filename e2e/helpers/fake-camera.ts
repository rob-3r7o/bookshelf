// Writes a short Y4M video that Chromium plays as its fake camera
// (--use-file-for-fake-video-capture), showing one EAN-13 barcode on a white frame.
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { drawEan13 } from '../../tests/helpers/ean13-image';

export const FAKE_CAMERA_ISBN = '9780306406157';
const WIDTH = 640;
const HEIGHT = 480;
const FRAMES = 5;

export function writeFakeCameraVideo(): string {
  const bars = drawEan13(FAKE_CAMERA_ISBN, { moduleWidth: 4, barHeight: 240, dark: 0, light: 255 });
  const luma = new Uint8Array(WIDTH * HEIGHT).fill(255);
  const left = Math.floor((WIDTH - bars.width) / 2);
  const top = Math.floor((HEIGHT - bars.height) / 2);
  for (let y = 0; y < bars.height; y++) {
    for (let x = 0; x < bars.width; x++) {
      luma[(top + y) * WIDTH + left + x] = bars.data[(y * bars.width + x) * 4] as number;
    }
  }
  const chroma = new Uint8Array((WIDTH / 2) * (HEIGHT / 2)).fill(128);
  const header = Buffer.from(`YUV4MPEG2 W${WIDTH} H${HEIGHT} F30:1 Ip A1:1 C420jpeg\n`);
  const frame = Buffer.concat([Buffer.from('FRAME\n'), luma, chroma, chroma]);
  const dir = path.join(tmpdir(), 'bookshelf-e2e');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'isbn-barcode.y4m');
  writeFileSync(file, Buffer.concat([header, ...Array.from({ length: FRAMES }, () => frame)]));
  return file;
}
