// How many pixels a picture has, from its first bytes: one that is too large to be shown on a phone
// must never be decoded to find that out. JPEG, PNG, WebP and GIF; null for anything else.

export interface PictureSize {
  width: number;
  height: number;
}

export function pictureSize(bytes: Uint8Array): PictureSize | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const says = (at: number, text: string) =>
    [...text].every((letter, i) => bytes[at + i] === letter.charCodeAt(0));
  try {
    const size =
      bytes[0] === 0xff && bytes[1] === 0xd8
        ? jpegSize(view)
        : says(1, 'PNG\r\n') && says(12, 'IHDR')
          ? { width: view.getUint32(16), height: view.getUint32(20) }
          : says(0, 'GIF8')
            ? { width: view.getUint16(6, true), height: view.getUint16(8, true) }
            : says(0, 'RIFF') && says(8, 'WEBP')
              ? webpSize(view, says)
              : null;
    return size && size.width > 0 && size.height > 0 ? size : null;
  } catch {
    return null; // It ends before it says so.
  }
}

/** The first frame header (SOF): every segment before it says how long it is. */
function jpegSize(view: DataView): PictureSize | null {
  for (let at = 2; ;) {
    if (view.getUint8(at) !== 0xff) return null;
    const marker = view.getUint8(at + 1);
    if (marker === 0xff) {
      at++;
      continue;
    }
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      return { height: view.getUint16(at + 5), width: view.getUint16(at + 7) };
    // The picture itself, or its end, and no size before.
    if (marker === 0xda || marker === 0xd9) return null;
    at += 2 + view.getUint16(at + 2);
  }
}

function webpSize(view: DataView, says: (at: number, text: string) => boolean): PictureSize | null {
  if (says(12, 'VP8X')) {
    const at = (i: number) => view.getUint16(i, true) + (view.getUint8(i + 2) << 16) + 1;
    return { width: at(24), height: at(27) };
  }
  if (says(12, 'VP8L')) {
    const bits = view.getUint32(21, true);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  return says(12, 'VP8 ')
    ? { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff }
    : null;
}
