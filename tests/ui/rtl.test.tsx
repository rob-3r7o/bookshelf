// P5B-4: in a right-to-left page the left and right arrows follow what is drawn.
import { Rating } from '@mui/material';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { OLSearchType } from '../../src/core/constants/enums/ol-search-type';
import type { OlSearchTypeChoice } from '../../src/ui/app-shell/routes';
import { ratingKeyDown } from '../../src/ui/common/rating-keys';
import { isolate } from '../../src/ui/common/rtl';
import { SearchTypeChips } from '../../src/ui/search-ol-screen/search-type-chips';

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('dir');
});

function Chips() {
  const [type, setType] = useState<OlSearchTypeChoice>(OLSearchType.general);
  return <SearchTypeChips value={type} onChange={setType} />;
}

const checked = () => screen.getByRole('radio', { checked: true }).dataset.testid;
const press = (key: string) =>
  fireEvent.keyDown(screen.getByRole('radio', { checked: true }), { key });

describe.each([
  ['ltr', 'ArrowRight', 'ArrowLeft'],
  ['rtl', 'ArrowLeft', 'ArrowRight'],
])('arrow keys, %s', (dir, forward, back) => {
  it('move the search type chips the way they look', () => {
    document.documentElement.dir = dir;
    render(<Chips />);
    press(forward);
    expect(checked()).toBe('ol-type-title');
    press(forward);
    expect(checked()).toBe('ol-type-author');
    press(back);
    expect(checked()).toBe('ol-type-title');
    // Up and down do not change with the direction.
    press('ArrowDown');
    expect(checked()).toBe('ol-type-author');
    press('ArrowUp');
    expect(checked()).toBe('ol-type-title');
  });

  it('go from "no rating" to the first star with the forward arrow', () => {
    document.documentElement.dir = dir;
    function Stars() {
      const [stars, setStars] = useState<number | null>(null);
      return (
        <Rating
          name="r"
          value={stars}
          precision={0.5}
          onChange={(_, value) => setStars(value)}
          onKeyDown={ratingKeyDown(0.5, setStars)}
        />
      );
    }
    const { container } = render(<Stars />);
    const radio = (value: string) =>
      container.querySelector<HTMLInputElement>(`input[value="${value}"]`)!;
    radio('').focus();
    expect(fireEvent.keyDown(radio(''), { key: back })).toBe(true);
    fireEvent.keyDown(radio(''), { key: forward });
    expect(radio('0.5').checked).toBe(true);
  });
});

it('isolates a title inside a sentence only where the directions can mix', () => {
  expect(isolate('Dune.')).toBe('Dune.');
  expect(isolate('חולית')).toBe('\u2068חולית\u2069');
  document.documentElement.dir = 'rtl';
  expect(isolate('Dune.')).toBe('\u2068Dune.\u2069');
});
