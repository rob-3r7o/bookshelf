import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import type { ChallengeStorage } from '../../src/logic/bloc/challenge-bloc/challenge-storage';
import { isEditing } from '../../src/logic/open-editors';
import {
  computeStatistics,
  statisticsForYear,
} from '../../src/logic/statistics/compute-statistics';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Reading } from '../../src/model/reading';
import { YearlyChallenge, type MonthlyGoal } from '../../src/model/yearly-challenge';
import { ReadingGoalCard } from '../../src/ui/statistics-screen/widgets/reading-goal-card';
import {
  displayGoal,
  parseGoalInput,
  stepGoalInput,
} from '../../src/ui/statistics-screen/widgets/goal-editor';
import { renderRoutes, stubStores } from './helpers/app-harness';

afterEach(() => cleanup());

const statistics = computeStatistics([]);
const snapshot = (
  books: number | null,
  pages: number | null,
  monthly: MonthlyGoal | null,
  raw = 'old',
) => ({
  raw,
  challenges: [new YearlyChallenge(2026, books, pages, monthly)],
  coversGeneration: '1',
});

/** A book of that many pages, finished on that day. */
const finished = (pages: number, day: string, id: number) =>
  new Book({
    id,
    title: `Book ${id}`,
    author: 'Writer',
    status: BookStatus.read,
    pages,
    readings: [new Reading(null, DartDateTime.parse(day))],
    dateAdded: DartDateTime.parse(day),
    dateModified: DartDateTime.parse(day),
  });

interface Monthly {
  monthly?: MonthlyGoal | null;
  today?: Date | null;
  books2026?: Book[];
}

function mount(
  books: number | null = null,
  pages: number | null = null,
  actualBooks = 0,
  { monthly = null, today = null, books2026 }: Monthly = {},
) {
  let write!: MockInstance<ChallengeStorage['changeIfUnchanged']>;
  const period = books2026
    ? statisticsForYear(computeStatistics(books2026), 2026)
    : { ...statistics.all, metrics: { ...statistics.all.metrics, finishedBooks: actualBooks } };
  const { stores, ...rest } = renderRoutes(
    ['/'],
    [
      {
        path: '/',
        element: (
          <ReadingGoalCard
            year={2026}
            period={period}
            today={today}
            snapshot={snapshot(books, pages, monthly)}
            generation={1}
          />
        ),
      },
    ],
    undefined,
    (lib) => {
      write = vi.spyOn(lib.challenges, 'changeIfUnchanged').mockResolvedValue('saved');
      return stubStores(lib);
    },
  );
  return { stores, write, ...rest };
}

describe('goal editor', () => {
  it('accepts only whole six-digit values and bounds both steppers', () => {
    for (const value of ['-1', '1.5', '1e3', ' 3', '3 ', '1000000'])
      expect(parseGoalInput(value)).toBe('invalid');
    expect(parseGoalInput('')).toBeNull();
    expect(parseGoalInput('0')).toBeNull();
    expect(parseGoalInput('999999')).toBe(999999);
    expect(stepGoalInput('', -1)).toBe('0');
    expect(stepGoalInput('999999', 500)).toBe('999999');
    expect(displayGoal(-5)).toBeNull();
    expect(displayGoal(1000000)).toBe(1000000);
  });

  it('sets books in an empty library, then keeps the draft after failure and retries', async () => {
    const { write } = mount();
    write.mockRejectedValueOnce(new Error('disk'));
    const button = screen.getByRole('button', { name: 'Set goal' });
    expect(isEditing()).toBe(false);
    fireEvent.click(button);
    fireEvent.change(screen.getByRole('textbox', { name: 'Finished books challenge' }), {
      target: { value: '2' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByText(/Could not save the goal/)).toBeTruthy());
    expect(isEditing()).toBe(true);
    expect(screen.getByRole('textbox', { name: 'Finished books challenge' })).toHaveProperty(
      'value',
      '2',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(write).toHaveBeenCalledTimes(2));
    expect(write).toHaveBeenLastCalledWith(2026, 2, null, expect.objectContaining({ raw: 'old' }), {
      books: null,
      pages: null,
    });
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Set goal' })),
    );
    expect(isEditing()).toBe(false);
  });

  it('keeps the draft on No and writes only after Yes', async () => {
    const { write } = mount(3, 500);
    fireEvent.click(screen.getByRole('button', { name: 'Edit goal' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Finished books challenge' }), {
      target: { value: '4' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(write).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    await waitFor(() =>
      expect(write).toHaveBeenCalledWith(2026, 4, 500, expect.anything(), {
        books: null,
        pages: null,
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Edit goal' })),
    );
  });

  it('locks the submitted draft until a slow write completes after dialog teardown', async () => {
    const { write } = mount(3, 500);
    let finish!: () => void;
    write.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = () => resolve('saved');
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Edit goal' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Finished books challenge' }), {
      target: { value: '2' },
    });
    const save = screen.getByRole('button', { name: 'Save' });
    save.focus();
    fireEvent.click(save);
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(write).toHaveBeenCalledWith(2026, 2, 500, expect.anything(), {
      books: null,
      pages: null,
    });
    const fields = screen.getAllByRole('textbox');
    const buttons = screen.getAllByRole('button');
    expect(fields).toHaveLength(2);
    expect(buttons).toHaveLength(6);
    for (const control of [...fields, ...screen.getAllByRole('checkbox'), ...buttons])
      expect(control).toHaveProperty('disabled', true);
    fireEvent.click(save);
    expect(write).toHaveBeenCalledOnce();
    finish();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Edit goal' })),
    );
  });

  it('reloads after a conflict detected under the storage lock without resubmitting', async () => {
    const { write, stores } = mount();
    write.mockResolvedValueOnce('conflict');
    const load = vi.spyOn(stores.challenges.getState(), 'load');
    fireEvent.click(screen.getByRole('button', { name: 'Set goal' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '6' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('alert')).textContent).toContain('The library changed');
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading statistics' }));
    await screen.findByRole('button', { name: 'Set goal' });
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(load).toHaveBeenCalledOnce();
    expect(write).toHaveBeenCalledOnce();
  });

  it('does not write an unchanged goal and supports pages-only removal', async () => {
    const { write } = mount(null, 500);
    fireEvent.click(screen.getByRole('button', { name: 'Edit goal' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(write).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Edit goal' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Add pages goal?' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    await waitFor(() =>
      expect(write).toHaveBeenCalledWith(2026, null, null, expect.anything(), {
        books: null,
        pages: null,
      }),
    );
  });

  it('keeps an imported oversized goal visible and requires a valid replacement', () => {
    const { write } = mount(1000000, -10);
    expect(screen.getByText('Finished books challenge: 0 of 1000000')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Edit goal' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Enter a whole number from 0 to 999999.')).toBeTruthy();
    expect(write).not.toHaveBeenCalled();
  });

  it('shows the uncapped actual while capping progress at 100 percent', () => {
    mount(2, null, 5);
    expect(screen.getByText('Finished books challenge: 5 of 2 · Goal attained')).toBeTruthy();
    expect(screen.getByText('100%')).toBeTruthy();
    const bar = screen.getByRole('progressbar', { name: 'Finished books challenge' });
    expect(bar.getAttribute('aria-valuenow')).toBe('100');
    expect(bar.getAttribute('aria-valuetext')).toBe('5 of 2');
  });
});

describe('monthly goals', () => {
  const monthly = { books: 2, pages: 500 };
  const field = (name: string) => screen.getByRole('textbox', { name });
  const button = (name: string) => screen.getByRole('button', { name });
  const press = (name: string) => fireEvent.click(button(name));
  const type = (name: string, value: string) =>
    fireEvent.change(field(name), { target: { value } });
  const box = () => screen.getByRole('checkbox', { name: 'Add a monthly goal' });
  // January reached both targets, February neither, March is under way.
  const year = [
    finished(300, '2026-01-03', 1),
    finished(300, '2026-01-31', 2),
    finished(100, '2026-03-01', 3),
  ];

  it('are set without a yearly goal, books counted by 1 and pages by 100', async () => {
    const { write } = mount();
    press('Set goal');
    expect(screen.queryByRole('textbox', { name: 'Books a month' })).toBeNull();
    fireEvent.click(box());
    for (const name of ['books', 'books', 'pages', 'pages']) press(`Increase monthly ${name} goal`);
    press('Decrease monthly books goal');
    press('Decrease monthly pages goal');
    expect(field('Books a month')).toHaveProperty('value', '1');
    expect(field('Pages a month')).toHaveProperty('value', '100');
    press('Save');
    // There was no goal to ask about.
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() =>
      expect(write).toHaveBeenCalledWith(2026, null, null, expect.anything(), {
        books: 1,
        pages: 100,
      }),
    );
  });

  it('asks before changing one, and keeps the yearly goal', async () => {
    const { write } = mount(null, null, 0, { monthly });
    press('Edit goal');
    expect(field('Books a month')).toHaveProperty('value', '2');
    expect(field('Pages a month')).toHaveProperty('value', '500');
    type('Books a month', '3');
    press('Save');
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(write).not.toHaveBeenCalled();
    press('Yes');
    await waitFor(() =>
      expect(write).toHaveBeenCalledWith(2026, null, null, expect.anything(), {
        books: 3,
        pages: 500,
      }),
    );
  });

  it('asks before adding one to a yearly goal', () => {
    const { write } = mount(12);
    press('Edit goal');
    fireEvent.click(box());
    type('Books a month', '1');
    press('Save');
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(write).not.toHaveBeenCalled();
  });

  it('are removed when their box is cleared, whatever the fields hold', async () => {
    const { write } = mount(10, null, 0, { monthly });
    press('Edit goal');
    type('Pages a month', 'x');
    fireEvent.click(box());
    press('Save');
    press('Yes');
    await waitFor(() =>
      expect(write).toHaveBeenCalledWith(2026, 10, null, expect.anything(), {
        books: null,
        pages: null,
      }),
    );
  });

  it('are not written when nothing changed', () => {
    const { write } = mount(10, 500, 0, { monthly: { books: null, pages: 20 } });
    press('Edit goal');
    expect(field('Books a month')).toHaveProperty('value', '');
    press('Save');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(write).not.toHaveBeenCalled();
    expect(button('Edit goal')).toBeTruthy();
  });

  it('reject what the yearly goal rejects, and take empty or 0 as none', () => {
    const { write } = mount();
    press('Set goal');
    fireEvent.click(box());
    type('Pages a month', '1e3');
    press('Save');
    expect(field('Pages a month').getAttribute('aria-invalid')).toBe('true');
    expect(field('Books a month').getAttribute('aria-invalid')).toBe('false');
    expect(screen.getByText('Enter a whole number from 0 to 999999.')).toBeTruthy();
    expect(write).not.toHaveBeenCalled();
    type('Pages a month', '');
    type('Books a month', '0');
    press('Save');
    // Nothing is left to set.
    expect(write).not.toHaveBeenCalled();
    expect(button('Set goal')).toBeTruthy();
  });

  it('show this month of the current year by name, without a pace', () => {
    mount(null, null, 0, { monthly, today: new Date(2026, 2, 10), books2026: year });
    expect(screen.getByRole('heading', { level: 3, name: 'Monthly goal: March' })).toBeTruthy();
    expect(screen.getByText('Books finished this month: 1 of 2')).toBeTruthy();
    expect(screen.getByText('Pages finished this month: 100 of 500')).toBeTruthy();
    const bar = screen.getByRole('progressbar', { name: 'Pages finished this month' });
    expect(bar.getAttribute('aria-valuenow')).toBe('20');
    expect(bar.getAttribute('aria-valuetext')).toBe('100 of 500');
    expect(screen.queryByText(/schedule/)).toBeNull();
    expect(screen.getByText('Months with the book goal reached: 1 of 2')).toBeTruthy();
    expect(screen.getByText('Months with the page goal reached: 1 of 2')).toBeTruthy();
  });

  it('show only the targets that are set, and say when the month reached one', () => {
    mount(null, null, 0, {
      monthly: { books: 1, pages: null },
      today: new Date(2026, 2, 10),
      books2026: year,
    });
    expect(screen.getByText('Books finished this month: 1 of 1 · Goal attained')).toBeTruthy();
    expect(screen.queryByText(/Pages/)).toBeNull();
    expect(screen.queryByText(/page goal/)).toBeNull();
    expect(screen.getByText('Months with the book goal reached: 2 of 3')).toBeTruthy();
    expect(screen.getAllByRole('progressbar')).toHaveLength(1);
  });

  it('count no months while that would be 0 of 0', () => {
    mount(null, null, 0, { monthly, today: new Date(2026, 0, 2), books2026: [] });
    expect(screen.getByText('Books finished this month: 0 of 2')).toBeTruthy();
    expect(screen.queryByText(/Months with/)).toBeNull();
  });

  it('count twelve months of a past year, without a current one', () => {
    mount(null, null, 0, { monthly, today: new Date(2027, 2, 10), books2026: year });
    expect(screen.getByText('Months with the book goal reached: 1 of 12')).toBeTruthy();
    expect(screen.getByText('Months with the page goal reached: 1 of 12')).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 3 })).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('name every field, button and bar once, and lock them all while saving', async () => {
    const { write } = mount(3, 500, 0, { monthly, today: new Date(2026, 2, 10) });
    write.mockReturnValueOnce(new Promise(() => undefined));
    for (const name of [
      'Finished books challenge',
      'Finished pages challenge',
      'Books finished this month',
      'Pages finished this month',
    ])
      expect(screen.getByRole('progressbar', { name })).toBeTruthy();
    press('Edit goal');
    const fields = [
      'Finished books challenge',
      'Finished pages challenge',
      'Books a month',
      'Pages a month',
    ];
    const buttons = [
      ...['books', 'pages', 'monthly books', 'monthly pages'].flatMap((what) => [
        `Decrease ${what} goal`,
        `Increase ${what} goal`,
      ]),
      'Cancel',
      'Save',
    ];
    // `getByRole` throws when a name is there twice.
    for (const name of fields) expect(field(name)).toBeTruthy();
    for (const name of buttons) expect(button(name)).toBeTruthy();
    expect(screen.getAllByRole('textbox')).toHaveLength(fields.length);
    expect(screen.getAllByRole('button')).toHaveLength(buttons.length);
    const controls = [
      ...screen.getAllByRole('textbox'),
      ...screen.getAllByRole('button'),
      ...screen.getAllByRole('checkbox'),
    ];
    type('Books a month', '4');
    press('Save');
    press('Yes');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    for (const control of controls) expect(control).toHaveProperty('disabled', true);
  });
});
