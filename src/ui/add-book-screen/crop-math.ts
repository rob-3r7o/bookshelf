// The arithmetic of the cover crop editor (plans/phase-3.md decision 2), kept free of the DOM so
// it can be tested on its own: quarter-turn rotation, aspect presets, percent <-> pixel
// rectangles and the canvas transform that draws a rotated, cropped region at the output size.
// The output size follows `resizeCoverToJpeg` (longer side at most COVER_MAX_SIDE, never enlarged).
import { scaledSize } from './resize-cover';

export type Rotation = 0 | 90 | 180 | 270;
export type CropPreset = 'free' | '1:1' | '2:3' | '3:4' | 'original';
export const CROP_PRESETS: readonly CropPreset[] = ['free', '1:1', '2:3', '3:4', 'original'];

/** A rectangle in percent of the (rotated) image, as react-image-crop reports it. */
export interface PercentRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A whole-pixel rectangle of the rotated image. */
export type PixelRect = PercentRect;

export interface Size {
  width: number;
  height: number;
}

/** Canvas `setTransform(a, b, c, d, e, f)` arguments. */
export type Matrix = readonly [number, number, number, number, number, number];

/** Quarter turn: `1` clockwise, `-1` counter-clockwise. */
export function rotateBy(rotation: Rotation, direction: 1 | -1): Rotation {
  return ((((rotation + direction * 90) % 360) + 360) % 360) as Rotation;
}

/** Size of the image after the rotation (a quarter turn swaps the sides). */
export function orientedSize(width: number, height: number, rotation: Rotation): Size {
  return rotation === 90 || rotation === 270 ? { width: height, height: width } : { width, height };
}

/** Width / height the preset locks the selection to; `undefined` = free. */
export function presetAspect(
  preset: CropPreset,
  width: number,
  height: number,
): number | undefined {
  switch (preset) {
    case 'free':
      return undefined;
    case '1:1':
      return 1;
    case '2:3':
      return 2 / 3;
    case '3:4':
      return 3 / 4;
    case 'original':
      return width / height;
  }
}

/** The largest selection of that aspect, centred; the whole image when `aspect` is undefined. */
export function centeredCrop(
  aspect: number | undefined,
  width: number,
  height: number,
): PercentRect {
  if (aspect === undefined || !(aspect > 0) || !(width > 0) || !(height > 0)) {
    return { x: 0, y: 0, width: 100, height: 100 };
  }
  let w = 100;
  let h = 100;
  if (aspect >= width / height) h = (width / aspect / height) * 100;
  else w = ((height * aspect) / width) * 100;
  return { x: (100 - w) / 2, y: (100 - h) / 2, width: w, height: h };
}

/** The selection after a quarter turn of the image, so it keeps covering the same picture. */
export function rotateRect(rect: PercentRect, direction: 1 | -1): PercentRect {
  return direction === 1
    ? { x: 100 - (rect.y + rect.height), y: rect.x, width: rect.height, height: rect.width }
    : { x: rect.y, y: 100 - (rect.x + rect.width), width: rect.height, height: rect.width };
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Whole pixels of a percent rectangle on a `width` × `height` image; at least 1 × 1, inside. */
export function percentToPixels(rect: PercentRect, width: number, height: number): PixelRect {
  const x = clamp(Math.round((rect.x / 100) * width), 0, Math.max(0, width - 1));
  const y = clamp(Math.round((rect.y / 100) * height), 0, Math.max(0, height - 1));
  return {
    x,
    y,
    width: clamp(Math.round((rect.width / 100) * width), 1, width - x),
    height: clamp(Math.round((rect.height / 100) * height), 1, height - y),
  };
}

/** Size of the stored JPEG for a crop: the longer side at most COVER_MAX_SIDE, never enlarged. */
export function outputSize(rect: Pick<PixelRect, 'width' | 'height'>, max?: number): Size {
  return scaledSize(rect.width, rect.height, max);
}

/** Maps a source pixel to the image after the rotation (`srcW` × `srcH` is the unrotated size). */
export function rotationMatrix(rotation: Rotation, srcW: number, srcH: number): Matrix {
  switch (rotation) {
    case 0:
      return [1, 0, 0, 1, 0, 0];
    case 90:
      return [0, 1, -1, 0, srcH, 0];
    case 180:
      return [-1, 0, 0, -1, srcW, srcH];
    case 270:
      return [0, -1, 1, 0, 0, srcW];
  }
}

/**
 * The transform that draws the unrotated source at (0, 0) so that the `rect` of the rotated image
 * fills an `out` sized canvas: rotate, move the rectangle to the origin, scale to the output.
 */
export function cropTransform(
  rect: PixelRect,
  out: Size,
  rotation: Rotation,
  srcW: number,
  srcH: number,
): Matrix {
  const [a, b, c, d, e, f] = rotationMatrix(rotation, srcW, srcH);
  const sx = out.width / rect.width;
  const sy = out.height / rect.height;
  return [sx * a, sy * b, sx * c, sy * d, sx * (e - rect.x), sy * (f - rect.y)];
}
