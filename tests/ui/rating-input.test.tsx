// P12-4: a rating in tenths of a star, set with the stars, "−"/"+" and by typing.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RatingType } from '../../src/core/constants/enums/rating-type';
import { setTexts } from '../../src/core/i18n/en';
import { isUnfinished, parseRating } from '../../src/ui/common/parse-rating';
import { RatingInput, type RatingInputHandle } from '../../src/ui/common/rating-input';
import { formatRating, ratingText } from '../../src/ui/common/rating-text';
import { RatingView } from '../../src/ui/common/rating-view';

afterEach(() => {
  cleanup();
  setTexts('en-US', {});
  document.documentElement.removeAttribute('dir');
  document.documentElement.removeAttribute('lang');
  vi.restoreAllMocks();
});

const ALL = Array.from({ length: 50 }, (_, i) => i + 1);
const words = (n: number) => `${Math.floor(n / 10)}.${n % 10}`;

function setup(initial: number | null = null, props: { readOnly?: boolean; reset?: boolean } = {}) {
  const changes: (number | null)[] = [];
  const ref = createRef<RatingInputHandle>();
  let outside!: (value: number | null) => void;
  function Harness() {
    const [value, setValue] = useState(initial);
    outside = setValue;
    return (
      <RatingInput
        {...props}
        ref={ref}
        value={value}
        onChange={(next) => {
          changes.push(next);
          setValue(next);
        }}
      />
    );
  }
  render(<Harness />);
  const settle = () => {
    let result: number | null | undefined;
    act(() => {
      result = ref.current!.settle();
    });
    return result;
  };
  return { changes, settle, outside: (v: number | null) => act(() => outside(v)) };
}

const field = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Rating out of 5' });
const stars = () => screen.getByRole('slider', { name: 'Your rating' });
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const minus = () => button('Decrease rating by 0.1');
const plus = () => button('Increase rating by 0.1');
const clear = () => button('Clear rating');
const fills = (root: Element = stars()) =>
  [...root.querySelectorAll('[data-fill]')].map((star) =>
    Math.round(+star.getAttribute('data-fill')!),
  );

function type(text: string, key: 'Enter' | 'blur' = 'Enter') {
  act(() => field().focus());
  fireEvent.change(field(), { target: { value: text } });
  if (key === 'Enter') fireEvent.keyDown(field(), { key: 'Enter' });
  else act(() => field().blur());
}

/** A click at `x` of the star row, which is 240 px wide from the left edge 10. */
function press(x: number) {
  vi.spyOn(stars(), 'getBoundingClientRect').mockReturnValue(
    DOMRect.fromRect({ x: 10, width: 240, height: 48 }),
  );
  fireEvent.click(stars(), { clientX: 10 + x });
}

describe('what is typed', () => {
  it('reads all 50 values, with a point or a comma, without rounding', () => {
    for (const n of ALL) {
      expect(parseRating(words(n))).toBe(n);
      expect(parseRating(words(n).replace('.', ','))).toBe(n);
    }
  });

  it.each([
    ['4', 40],
    [' 5 ', 50],
    ['4.', 40],
    ['.7', 7],
    [',7', 7],
    ['٣٫٧', 37],
    ['۳.۷', 37],
    ['३,७', 37],
    ['３.７', 37],
    ['', null],
    ['  ', null],
  ])('%j → %s', (text, tenths) => expect(parseRating(text)).toBe(tenths));

  it.each(['0', '0.0', '.', '6', '37', '5.1', '3.75', '3.7.', '-1', '1e1', 'abc', '3 7'])(
    '%j is no rating',
    (text) => expect(parseRating(text)).toBeUndefined(),
  );

  it('knows which texts one more key may complete', () => {
    for (const text of ['0', '0.', '.', ',']) expect(isUnfinished(text), text).toBe(true);
    for (const text of ['6', '37', '3.75', 'a']) expect(isUnfinished(text), text).toBe(false);
  });

  it('is written back with one decimal, in the language of the app', () => {
    expect(ALL.map(formatRating)).toEqual(ALL.map(words));
    document.documentElement.lang = 'it-IT';
    expect(ALL.map(formatRating)).toEqual(ALL.map((n) => words(n).replace('.', ',')));
    for (const n of ALL) expect(parseRating(formatRating(n))).toBe(n);
    document.documentElement.lang = 'ar-SA';
    expect(formatRating(37)).toBe('3.7');
  });
});

describe('typing in the control', () => {
  it.each(['Enter', 'blur'] as const)('counts on %s, in whole tenths', (key) => {
    document.documentElement.lang = 'it-IT';
    const { changes } = setup();
    type('3,7', key);
    expect(changes).toEqual([37]);
    expect(field().value).toBe('3,7');
    expect(stars().getAttribute('aria-valuetext')).toBe('3,7 out of 5');
  });

  it('selects the number when it is entered, but never what was typed since', () => {
    vi.useFakeTimers();
    setup(37);
    const selected = () => field().value.slice(field().selectionStart!, field().selectionEnd!);
    act(() => field().focus());
    field().setSelectionRange(3, 3);
    vi.runAllTimers();
    expect(selected()).toBe('3.7');
    act(() => field().blur());
    act(() => field().focus());
    fireEvent.change(field(), { target: { value: '4,' } });
    vi.runAllTimers();
    expect(selected()).toBe('');
    vi.useRealTimers();
  });

  it('keeps wrong text with a message, and refuses to be saved', () => {
    const { changes, settle } = setup(40);
    type('37', 'blur');
    expect(field().value).toBe('37');
    expect(field().getAttribute('aria-invalid')).toBe('true');
    const message = screen.getByRole('alert');
    expect(message.textContent).toBe(
      'Enter a rating from 0.1 to 5 with at most one decimal place.',
    );
    expect(field().getAttribute('aria-describedby')).toBe(message.id);
    expect([minus().disabled, plus().disabled, clear().disabled]).toEqual([true, true, false]);
    expect(fills()).toEqual([100, 100, 100, 100, 0]);
    expect(settle()).toBeUndefined();
    expect(document.activeElement).toBe(field());
    expect(changes).toEqual([]);
  });

  it('says so at once when no further key can help, else only on leaving', () => {
    setup();
    act(() => field().focus());
    fireEvent.change(field(), { target: { value: '0.' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.change(field(), { target: { value: '7' } });
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.change(field(), { target: { value: '0' } });
    act(() => field().blur());
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('settles what was not confirmed yet', () => {
    const { changes, settle } = setup();
    act(() => field().focus());
    fireEvent.change(field(), { target: { value: '2.4' } });
    expect(settle()).toBe(24);
    expect(changes).toEqual([24]);
  });

  it('clears with an empty field, and takes the typing back with Escape', () => {
    const { changes } = setup(37);
    type('');
    expect(changes).toEqual([null]);
    expect(field().placeholder).toBe('—');
    act(() => field().focus());
    fireEvent.change(field(), { target: { value: '9' } });
    // Stopped, so that a dialog around it stays open.
    expect(fireEvent.keyDown(field(), { key: 'Escape' })).toBe(false);
    expect(field().value).toBe('');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(fireEvent.keyDown(field(), { key: 'Escape' })).toBe(true);
  });

  it('is replaced by a star, by Clear and by a value from outside', () => {
    const { changes, outside } = setup();
    type('9');
    press(200);
    expect(changes).toEqual([45]);
    expect([field().value, screen.queryByRole('alert')]).toEqual(['4.5', null]);
    type('9');
    fireEvent.click(clear());
    expect([field().value, screen.queryByRole('alert')]).toEqual(['', null]);
    type('9');
    outside(12);
    expect(field().value).toBe('1.2');
  });

  it('moves by a tenth with up and down', () => {
    const { changes } = setup(37);
    fireEvent.keyDown(field(), { key: 'ArrowUp' });
    fireEvent.keyDown(field(), { key: 'ArrowDown' });
    fireEvent.keyDown(field(), { key: 'ArrowDown' });
    expect(changes).toEqual([38, 37, 36]);
  });
});

describe('the buttons', () => {
  it('go through all 50 values and back, one whole tenth at a time', () => {
    const { changes } = setup();
    expect([minus().disabled, clear().disabled]).toEqual([true, true]);
    for (const n of ALL) {
      fireEvent.click(plus());
      expect(field().value).toBe(words(n));
      expect(stars().getAttribute('aria-valuenow')).toBe(String(n / 10));
    }
    expect(plus().disabled).toBe(true);
    expect(changes).toEqual(ALL);
    changes.length = 0;
    for (let i = 0; i < 49; i++) fireEvent.click(minus());
    expect(changes).toEqual(ALL.slice(0, 49).reverse());
    expect(minus().disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toBe('0.1 out of 5');
  });

  it('clear the rating, say so and lead to the stars', () => {
    const { changes } = setup(37);
    fireEvent.click(clear());
    expect(changes).toEqual([null]);
    expect(document.activeElement).toBe(stars());
    expect(screen.getByRole('status').textContent).toBe('Not rated');
  });

  it('are named "Reset" where they only take back a choice', () => {
    setup(null, { reset: true });
    expect(button('Reset rating choice').textContent).toBe('Reset');
  });

  it('keep a stored 0 until the reader changes it', () => {
    const { changes, settle } = setup(0);
    expect(field().value).toBe('0.0');
    expect(minus().disabled).toBe(true);
    expect(clear().disabled).toBe(false);
    act(() => field().focus());
    act(() => field().blur());
    expect(settle()).toBe(0);
    expect(changes).toEqual([]);
    fireEvent.click(plus());
    expect(changes).toEqual([1]);
  });
});

describe('the stars', () => {
  it('give a half or a whole star where they are pressed, and keep it when pressed again', () => {
    const { changes } = setup();
    press(10);
    press(30);
    press(180);
    press(180);
    press(239);
    expect(changes).toEqual([5, 10, 40, 50]);
  });

  it('count from the right in a right-to-left page', () => {
    document.documentElement.dir = 'rtl';
    const { changes } = setup();
    press(10);
    press(239);
    expect(changes).toEqual([50, 5]);
  });

  it('are filled to the tenth', () => {
    setup(37);
    // The drawn star is 20 of 24 units: 0.7 of it ends at 8 twelfths of the icon.
    expect(fills()).toEqual([100, 100, 100, 67, 0]);
  });

  it('show what a mouse would choose, a finger nothing', () => {
    setup(10);
    vi.spyOn(stars(), 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ x: 0, width: 240, height: 48 }),
    );
    fireEvent.pointerMove(stars(), { clientX: 190, pointerType: 'touch' });
    expect(fills()).toEqual([100, 0, 0, 0, 0]);
    expect(field().value).toBe('1.0');
    fireEvent.pointerMove(stars(), { clientX: 190, pointerType: 'mouse' });
    expect(fills()).toEqual([100, 100, 100, 100, 0]);
    expect(field().value).toBe('4.0');
    // What the control says is the rating, not what is under the mouse.
    expect(stars().getAttribute('aria-valuetext')).toBe('1.0 out of 5');
    fireEvent.pointerLeave(stars(), { pointerType: 'mouse' });
    expect(fills()).toEqual([100, 0, 0, 0, 0]);
    expect(field().value).toBe('1.0');
  });

  it('never put the previewed number over typed text or a field in use', () => {
    setup(10);
    vi.spyOn(stars(), 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ x: 0, width: 240, height: 48 }),
    );
    const hover = () => fireEvent.pointerMove(stars(), { clientX: 190, pointerType: 'mouse' });
    type('37', 'blur');
    hover();
    expect(field().value).toBe('37');
    type('2', 'blur');
    act(() => field().focus());
    hover();
    expect(field().value).toBe('2.0');
  });

  it.each([
    ['ltr', 'ArrowRight', 'ArrowLeft'],
    ['rtl', 'ArrowLeft', 'ArrowRight'],
  ])('move by half stars with the arrows (%s), without going round', (dir, forward, back) => {
    document.documentElement.dir = dir;
    const { changes } = setup();
    const key = (name: string) => fireEvent.keyDown(stars(), { key: name });
    key(forward);
    key('ArrowUp');
    key('ArrowUp');
    key(back);
    key('ArrowDown');
    key('ArrowDown');
    key('End');
    key(forward);
    key('Home');
    expect(changes).toEqual([5, 10, 15, 10, 5, 50, 5]);
  });

  it.each([
    ['ltr', 'ArrowLeft'],
    ['rtl', 'ArrowRight'],
  ])('give nothing backwards or down from no rating (%s)', (dir, back) => {
    document.documentElement.dir = dir;
    const { changes } = setup();
    // Still handled: the page must not scroll.
    expect(fireEvent.keyDown(stars(), { key: back })).toBe(false);
    expect(fireEvent.keyDown(stars(), { key: 'ArrowDown' })).toBe(false);
    expect(changes).toEqual([]);
    expect(stars().getAttribute('aria-valuetext')).toBe('Not rated');
  });

  /** A tap or a click at `x`, with what made it. */
  const pressWith = (kind: string, x: number) => {
    fireEvent.pointerDown(stars(), { pointerType: kind });
    press(x);
  };

  it.each(['touch', 'pen'])(
    'give a whole star at the middle to a %s: the half is the first 40 %%',
    (kind) => {
      const { changes } = setup();
      pressWith(kind, 168); // the middle of the fourth star
      pressWith(kind, 163); // 40 % of it
      pressWith(kind, 164);
      expect(changes).toEqual([40, 35, 40]);
    },
  );

  it('keep equal halves for a mouse, also right after a finger', () => {
    const { changes } = setup();
    pressWith('touch', 168);
    pressWith('mouse', 168);
    pressWith('mouse', 169);
    expect(changes).toEqual([40, 35, 40]);
  });

  it('measure the 40 % from the right in a right-to-left page', () => {
    document.documentElement.dir = 'rtl';
    const { changes } = setup();
    pressWith('touch', 240 - 19); // 40 % of the first star, from its right
    pressWith('touch', 240 - 24);
    expect(changes).toEqual([5, 10]);
  });

  it('are outlines where they are empty', () => {
    setup(37);
    expect(stars().querySelectorAll('[data-testid="StarBorderIcon"]')).toHaveLength(5);
  });

  it.each([
    [37, 'ArrowRight', 40],
    [37, 'ArrowLeft', 35],
    [3, 'ArrowRight', 5],
    [3, 'ArrowLeft', 3],
    [48, 'ArrowUp', 50],
  ])('from %i, %s gives %i', (from, key, to) => {
    const { changes } = setup(from);
    fireEvent.keyDown(stars(), { key });
    expect(changes).toEqual(from === to ? [] : [to]);
  });

  it('are a slider that says the rating', () => {
    setup();
    const at = (name: string) => stars().getAttribute(name);
    expect([at('aria-valuemin'), at('aria-valuemax'), at('aria-valuetext')]).toEqual([
      '0',
      '5',
      'Not rated',
    ]);
  });

  it('and the rest change nothing while the form is saving', () => {
    const { changes } = setup(37, { readOnly: true });
    press(10);
    fireEvent.keyDown(stars(), { key: 'End' });
    fireEvent.keyDown(field(), { key: 'ArrowUp' });
    fireEvent.click(plus());
    fireEvent.click(minus());
    fireEvent.click(clear());
    expect(changes).toEqual([]);
    expect(field().readOnly).toBe(true);
    expect(plus().getAttribute('aria-disabled')).toBe('true');
  });
});

describe('a rating as it is shown', () => {
  const shown = (rating: number | null, type: RatingType) => {
    render(<RatingView rating={rating} type={type} size={20} />);
    const view = screen.getByRole('img');
    const result = [view.getAttribute('aria-label'), view.textContent];
    cleanup();
    return result;
  };

  it('is stars with the number, or the number alone', () => {
    expect(shown(37, RatingType.bar)).toEqual(['3.7 out of 5', '3.7']);
    expect(shown(40, RatingType.number)).toEqual(['4.0 out of 5', '4.0']);
    expect(shown(0, RatingType.number)).toEqual(['0.0 out of 5', '0.0']);
    expect(shown(null, RatingType.bar)).toEqual(['Not rated', '']);
    expect(shown(null, RatingType.number)).toEqual(['Not rated', '—']);
    // No full star beside "—".
    render(<RatingView rating={null} type={RatingType.number} size={20} />);
    expect(screen.queryByTestId('StarIcon')).toBeNull();
    cleanup();
    expect(ratingText(5)).toBe('0.5 out of 5');
  });
});
