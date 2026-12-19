// Port of lib/ui/common/blur_hash_background.dart: the decoded blurhash drawn on a small canvas
// that the browser stretches (smoothly) over its box. Decode only; the hash comes from the book.
import { Box } from '@mui/material';
import { useEffect, useRef } from 'react';
import { decodeBlurHash } from './blur-hash';

const SIZE = 32;

export function BlurHashBackground({
  blurHash,
  opacity = 1,
}: {
  blurHash: string;
  opacity?: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const pixels = decodeBlurHash(blurHash, SIZE, SIZE);
    const ctx = el?.getContext('2d');
    if (!el || !ctx || !pixels) return;
    const image = ctx.createImageData(SIZE, SIZE);
    image.data.set(pixels);
    ctx.putImageData(image, 0, 0);
  }, [blurHash]);
  return (
    <Box
      component="canvas"
      ref={canvas}
      width={SIZE}
      height={SIZE}
      aria-hidden="true"
      data-testid="blur-hash-background"
      sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity }}
    />
  );
}
