import { Rating } from '@mui/material';
import { fireEvent, render } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { ratingKeyDown } from '../../src/ui/common/rating-keys';

function Stars() {
  const [stars, setStars] = useState<number | null>(null);
  return (
    <Rating
      name="r"
      value={stars}
      precision={0.5}
      onChange={(_, v) => setStars(v)}
      onKeyDown={ratingKeyDown(0.5, setStars)}
    />
  );
}

function radio(container: HTMLElement, value: string) {
  return container.querySelector<HTMLInputElement>(`input[type="radio"][value="${value}"]`)!;
}
const emptyRadio = (container: HTMLElement) => radio(container, '');

describe('rating keys (WebKit does not wrap radio groups)', () => {
  it.each(['ArrowRight', 'ArrowDown'])('%s on "no rating" selects and focuses ½ star', (key) => {
    const { container } = render(<Stars />);
    const empty = emptyRadio(container);
    empty.focus();
    fireEvent.keyDown(empty, { key });
    const half = radio(container, '0.5');
    expect(half.checked).toBe(true);
    expect(document.activeElement).toBe(half);
  });

  it('leaves other keys and other radios to the browser', () => {
    const { container } = render(<Stars />);
    const empty = emptyRadio(container);
    empty.focus();
    expect(fireEvent.keyDown(empty, { key: 'ArrowLeft' })).toBe(true);
    const two = radio(container, '2');
    expect(fireEvent.keyDown(two, { key: 'ArrowRight' })).toBe(true);
    expect(empty.checked).toBe(true);
  });
});
