import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { ChallengeStorage } from '../../src/logic/bloc/challenge-bloc/challenge-storage';
import { computeStatistics } from '../../src/logic/statistics/compute-statistics';
import { YearlyChallenge } from '../../src/model/yearly-challenge';
import { ReadingGoalCard } from '../../src/ui/statistics-screen/widgets/reading-goal-card';
import {
  displayGoal,
  parseGoalInput,
  stepGoalInput,
} from '../../src/ui/statistics-screen/widgets/goal-editor';
import { renderRoutes, stubStores } from './helpers/app-harness';

afterEach(() => cleanup());

const statistics = computeStatistics([]);
const snapshot = (books: number | null, pages: number | null, raw = 'old') => ({
  raw,
  challenges: [new YearlyChallenge(2026, books, pages)],
  coversGeneration: '1',
});

function mount(books: number | null = null, pages: number | null = null, actualBooks = 0) {
  let write!: MockInstance<ChallengeStorage['changeIfUnchanged']>;
  const period = {
    ...statistics.all,
    metrics: { ...statistics.all.metrics, finishedBooks: actualBooks },
  };
  const { stores, ...rest } = renderRoutes(
    ['/'],
    [
      {
        path: '/',
        element: (
          <ReadingGoalCard
            year={2026}
            period={period}
            snapshot={snapshot(books, pages)}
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
    fireEvent.click(button);
    fireEvent.change(screen.getByRole('textbox', { name: 'Finished books challenge' }), {
      target: { value: '2' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByText(/Could not save the goal/)).toBeTruthy());
    expect(screen.getByRole('textbox', { name: 'Finished books challenge' })).toHaveProperty(
      'value',
      '2',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(write).toHaveBeenCalledTimes(2));
    expect(write).toHaveBeenLastCalledWith(2026, 2, null, expect.objectContaining({ raw: 'old' }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Set goal' })),
    );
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
    await waitFor(() => expect(write).toHaveBeenCalledWith(2026, 4, 500, expect.anything()));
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
    expect(write).toHaveBeenCalledWith(2026, 2, 500, expect.anything());
    const fields = screen.getAllByRole('textbox');
    const buttons = screen.getAllByRole('button');
    expect(fields).toHaveLength(2);
    expect(buttons).toHaveLength(6);
    for (const control of [...fields, screen.getByRole('checkbox'), ...buttons])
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
    await waitFor(() => expect(write).toHaveBeenCalledWith(2026, null, null, expect.anything()));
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
