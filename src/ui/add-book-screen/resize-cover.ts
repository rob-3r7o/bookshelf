// Part of the port of lib/ui/add_book_screen/widgets/cover_view_edit.dart ("load cover from
// storage"). A cover from the device is resized to at most 1024 px on its longer side and stored
// as a JPEG, quality 0.9. The crop editor (crop-render.ts) follows the same rules, and its callers
// compute the blurhash of the result (plans/phase-3.md contract 1).
export const COVER_MAX_SIDE = 1024;
export const COVER_QUALITY = 0.9;

/** Size after scaling `width` × `height` down so the longer side is at most `max` (never up). */
export function scaledSize(
  width: number,
  height: number,
  max: number = COVER_MAX_SIDE,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= max) return { width, height };
  const scale = max / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  close(): void;
}

/** Decodes an image file, EXIF orientation applied; the caller closes the result. */
export async function decodeImage(file: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    // Applies the EXIF orientation, so phone photos are not stored sideways.
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      close: () => bitmap.close(),
    };
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      close: () => undefined,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Resized JPEG bytes of an image file; rejects when the file is not an image the browser can decode. */
export async function resizeCoverToJpeg(file: Blob): Promise<Uint8Array> {
  const image = await decodeImage(file);
  try {
    if (image.width < 1 || image.height < 1) throw new Error('The image is empty');
    const { width, height } = scaledSize(image.width, image.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No 2d canvas');
    // JPEG has no transparency: paint white first, or a transparent PNG would turn black.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image.source, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', COVER_QUALITY),
    );
    if (blob === null) throw new Error('The image could not be encoded');
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    image.close();
  }
}
