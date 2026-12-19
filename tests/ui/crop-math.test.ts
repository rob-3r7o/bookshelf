// The arithmetic of the cover crop editor, without the DOM.
import { describe, expect, it } from 'vitest';
import {
  centeredCrop,
  cropTransform,
  orientedSize,
  outputSize,
  percentToPixels,
  presetAspect,
  rotateBy,
  rotateRect,
  rotationMatrix,
  type Matrix,
  type Rotation,
} from '../../src/ui/add-book-screen/crop-math';

const apply = (m: Matrix, x: number, y: number): [number, number] => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
];

describe('rotation', () => {
  it('turns by quarters and wraps around', () => {
    expect(rotateBy(0, 1)).toBe(90);
    expect(rotateBy(270, 1)).toBe(0);
    expect(rotateBy(0, -1)).toBe(270);
    expect(rotateBy(90, -1)).toBe(0);
    let r: Rotation = 0;
    for (let i = 0; i < 4; i++) r = rotateBy(r, 1);
    expect(r).toBe(0);
  });

  it('swaps the sides on a quarter turn only', () => {
    expect(orientedSize(400, 600, 0)).toEqual({ width: 400, height: 600 });
    expect(orientedSize(400, 600, 90)).toEqual({ width: 600, height: 400 });
    expect(orientedSize(400, 600, 180)).toEqual({ width: 400, height: 600 });
    expect(orientedSize(400, 600, 270)).toEqual({ width: 600, height: 400 });
  });

  it('maps source corners to the rotated image', () => {
    // A 400 × 600 source (width × height) turned 90° clockwise is 600 × 400.
    const cw = rotationMatrix(90, 400, 600);
    expect(apply(cw, 0, 0)).toEqual([600, 0]); // top-left goes to top-right
    expect(apply(cw, 400, 0)).toEqual([600, 400]); // top-right to bottom-right
    expect(apply(cw, 0, 600)).toEqual([0, 0]); // bottom-left to top-left
    const half = rotationMatrix(180, 400, 600);
    expect(apply(half, 0, 0)).toEqual([400, 600]);
    const ccw = rotationMatrix(270, 400, 600);
    expect(apply(ccw, 0, 0)).toEqual([0, 400]); // top-left to bottom-left
    expect(apply(ccw, 400, 600)).toEqual([600, 0]);
    expect(rotationMatrix(0, 400, 600)).toEqual([1, 0, 0, 1, 0, 0]);
  });
});

describe('aspect presets', () => {
  it('knows each preset', () => {
    expect(presetAspect('free', 400, 600)).toBeUndefined();
    expect(presetAspect('1:1', 400, 600)).toBe(1);
    expect(presetAspect('2:3', 400, 600)).toBeCloseTo(0.6667, 4);
    expect(presetAspect('3:4', 400, 600)).toBe(0.75);
    expect(presetAspect('original', 400, 600)).toBeCloseTo(0.6667, 4);
    expect(presetAspect('original', 600, 400)).toBe(1.5);
  });

  it('centres the biggest selection of the shape', () => {
    expect(centeredCrop(undefined, 400, 600)).toEqual({ x: 0, y: 0, width: 100, height: 100 });
    // 1:1 on 400 × 600: 400 × 400, a third of the height off the top and bottom.
    const square = centeredCrop(1, 400, 600);
    expect(square.width).toBe(100);
    expect(square.height).toBeCloseTo(66.667, 2);
    expect(square.y).toBeCloseTo(16.667, 2);
    // 2:3 on a 600 × 400 landscape picture: full height, 267 wide, centred.
    const portrait = centeredCrop(2 / 3, 600, 400);
    expect(portrait.height).toBe(100);
    expect(portrait.width).toBeCloseTo(44.444, 2);
    expect(portrait.x).toBeCloseTo(27.778, 2);
    // The aspect of the image itself is the whole image.
    expect(centeredCrop(400 / 600, 400, 600)).toEqual({ x: 0, y: 0, width: 100, height: 100 });
  });
});

describe('selections', () => {
  it('turns a selection with the picture', () => {
    const rect = { x: 10, y: 20, width: 30, height: 40 };
    expect(rotateRect(rect, 1)).toEqual({ x: 40, y: 10, width: 40, height: 30 });
    expect(rotateRect(rect, -1)).toEqual({ x: 20, y: 60, width: 40, height: 30 });
    // Four quarter turns bring it back; clockwise then counter-clockwise too.
    let r = rect;
    for (let i = 0; i < 4; i++) r = rotateRect(r, 1);
    expect(r).toEqual(rect);
    expect(rotateRect(rotateRect(rect, 1), -1)).toEqual(rect);
  });

  it('turns percent into whole pixels inside the image, at least 1 × 1', () => {
    expect(percentToPixels({ x: 0, y: 0, width: 100, height: 100 }, 400, 600)).toEqual({
      x: 0,
      y: 0,
      width: 400,
      height: 600,
    });
    expect(percentToPixels({ x: 25, y: 10, width: 50, height: 50 }, 400, 600)).toEqual({
      x: 100,
      y: 60,
      width: 200,
      height: 300,
    });
    // Rounding or an over-eager drag never leaves the image.
    expect(percentToPixels({ x: 99.9, y: 99.9, width: 50, height: 50 }, 400, 600)).toEqual({
      x: 400 - 1,
      y: 600 - 1,
      width: 1,
      height: 1,
    });
    expect(percentToPixels({ x: 50, y: 50, width: 0, height: 0 }, 400, 600)).toMatchObject({
      width: 1,
      height: 1,
    });
  });
});

describe('output', () => {
  it('keeps small crops and scales big ones to at most 1024 px, aspect kept', () => {
    expect(outputSize({ width: 300, height: 500 })).toEqual({ width: 300, height: 500 });
    expect(outputSize({ width: 1024, height: 1024 })).toEqual({ width: 1024, height: 1024 });
    expect(outputSize({ width: 4000, height: 3000 })).toEqual({ width: 1024, height: 768 });
    expect(outputSize({ width: 3000, height: 6000 })).toEqual({ width: 512, height: 1024 });
    expect(outputSize({ width: 2, height: 5000 })).toEqual({ width: 1, height: 1024 });
  });

  it('draws the selected region of the rotated source over the whole output', () => {
    // 400 × 600 source, turned 90° clockwise (600 × 400), crop the right half: x 300..600.
    const rect = { x: 300, y: 0, width: 300, height: 400 };
    const out = outputSize(rect); // not enlarged
    expect(out).toEqual({ width: 300, height: 400 });
    const m = cropTransform(rect, out, 90, 400, 600);
    // The source's top-left (0, 0) lands at x 600 of the rotated image: the output's right edge.
    expect(apply(m, 0, 0)).toEqual([300, 0]);
    // The source's bottom-left (0, 600) is the rotated image's top-left: left of the crop, outside.
    expect(apply(m, 0, 600)).toEqual([-300, 0]);
    expect(apply(m, 400, 0)).toEqual([300, 400]);
  });

  it('scales the region to the output size', () => {
    const rect = { x: 0, y: 0, width: 4000, height: 2000 };
    const out = outputSize(rect);
    expect(out).toEqual({ width: 1024, height: 512 });
    const m = cropTransform(rect, out, 0, 4000, 2000);
    expect(apply(m, 4000, 2000)).toEqual([1024, 512]);
    // A region that does not start at the origin moves to it.
    const part = { x: 1000, y: 500, width: 2000, height: 1000 };
    const m2 = cropTransform(part, outputSize(part), 0, 4000, 2000);
    expect(apply(m2, 1000, 500)).toEqual([0, 0]);
    expect(apply(m2, 3000, 1500)).toEqual([1024, 512]);
  });
});
