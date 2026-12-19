// The canvas side of the cover crop editor: a rotated preview for the crop widget and the final
// JPEG of the selected region (longer side at most 1024 px, quality 0.9: the `resizeCoverToJpeg`
// rules). The arithmetic is in crop-math.ts.
import {
  cropTransform,
  orientedSize,
  outputSize,
  type PixelRect,
  type Rotation,
  type Size,
} from './crop-math';
import { COVER_QUALITY, decodeImage, scaledSize, type DecodedImage } from './resize-cover';

export { decodeImage, type DecodedImage };

/** The longer side of the preview the crop widget shows (the source can be a 40 MP photo). */
const PREVIEW_MAX_SIDE = 1600;

function drawRegion(
  image: DecodedImage,
  rotation: Rotation,
  rect: PixelRect,
  out: Size,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = out.width;
  canvas.height = out.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2d canvas');
  // JPEG has no transparency: paint white first, or a transparent PNG would turn black.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, out.width, out.height);
  context.imageSmoothingQuality = 'high';
  context.setTransform(...cropTransform(rect, out, rotation, image.width, image.height));
  context.drawImage(image.source, 0, 0);
  return canvas;
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The image could not be encoded'))),
      'image/jpeg',
      quality,
    ),
  );
}

/** An object URL of the whole image turned by `rotation` (the caller revokes it). */
export async function renderPreviewUrl(image: DecodedImage, rotation: Rotation): Promise<string> {
  const full = orientedSize(image.width, image.height, rotation);
  const canvas = drawRegion(
    image,
    rotation,
    { x: 0, y: 0, ...full },
    scaledSize(full.width, full.height, PREVIEW_MAX_SIDE),
  );
  return URL.createObjectURL(await toJpeg(canvas, COVER_QUALITY));
}

/** The stored cover: `rect` (pixels of the rotated image) as a JPEG of at most 1024 px. */
export async function renderCropToJpeg(
  image: DecodedImage,
  rotation: Rotation,
  rect: PixelRect,
): Promise<Uint8Array> {
  const canvas = drawRegion(image, rotation, rect, outputSize(rect));
  return new Uint8Array(await (await toJpeg(canvas, COVER_QUALITY)).arrayBuffer());
}
