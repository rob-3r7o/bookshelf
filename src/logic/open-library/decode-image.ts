// Default "does this decode?" check of `downloadCover`: the browser decodes the bytes and reports
// the size. Tests inject a fake (node has no `createImageBitmap`).

export interface DecodedSize {
  width: number;
  height: number;
}

/** Decodes `bytes` and returns the pixel size; rejects when they are not a decodable image. */
export type DecodeImage = (bytes: Uint8Array, contentType: string) => Promise<DecodedSize>;

export const decodeImageSize: DecodeImage = async (bytes, contentType) => {
  const blob = new Blob([new Uint8Array(bytes)], { type: contentType });
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    try {
      return { width: bitmap.width, height: bitmap.height };
    } finally {
      bitmap.close();
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { width: image.naturalWidth, height: image.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
};
