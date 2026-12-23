// @vitest-environment jsdom
// P5A-6: the list order and default tags screens. Dragging is covered by the e2e spec.
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { newBookDefaults } from '../../src/ui/search-ol-screen/new-book-defaults';
import { renderRoutes } from './helpers/app-harness';
import { setViewportWidth } from './helpers/viewport';

beforeEach(() => {
  setViewportWidth(390);
  window.history.replaceState({ idx: 0 }, '');
});
afterEach(cleanup);

const button = (name: string) => screen.getByRole('button', { name });
const rows = () =>
  screen.getAllByTestId('lists-order-row').map((row) => row.querySelector('p')?.textContent);

describe('Book lists order screen', () => {
  it('moves a list with the buttons, announces it and keeps the focus', async () => {
    const { stores } = renderRoutes(['/settings/lists-order']);
    await screen.findByTestId('route-settings-lists-order');
    expect(rows()).toEqual(['Finished', 'In progress', 'For later', 'Unfinished']);
    const down = button('Move Finished down');
    down.focus();
    fireEvent.click(down);
    expect(rows()).toEqual(['In progress', 'Finished', 'For later', 'Unfinished']);
    expect(screen.getByRole('status').textContent).toBe('Finished moved to position 2 of 4');
    expect(document.activeElement).toBe(button('Move Finished down'));
    fireEvent.click(down);
    fireEvent.click(down);
    expect(rows()).toEqual(['In progress', 'For later', 'Unfinished', 'Finished']);
    expect(stores.listsOrder.getState().order.at(-1)).toBe(BookStatus.read);
    // At the end the button stays focusable and does nothing.
    expect(down.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(down);
    expect(screen.getByRole('status').textContent).toBe('Finished moved to position 4 of 4');
    expect(document.activeElement).toBe(down);
  });

  it('moves a list with the arrow keys on its handle', async () => {
    renderRoutes(['/settings/lists-order']);
    await screen.findByTestId('route-settings-lists-order');
    const handle = button('Drag to reorder Unfinished');
    handle.focus();
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    expect(rows()).toEqual(['Finished', 'Unfinished', 'In progress', 'For later']);
    expect(document.activeElement).toBe(handle);
    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    expect(screen.getByRole('status').textContent).toBe('Unfinished moved to position 3 of 4');
  });
});

describe('Default tags screen', () => {
  const chips = () =>
    screen
      .queryAllByTestId('default-tag-chip')
      .map((chip) => [chip.textContent, chip.getAttribute('aria-pressed')]);
  const field = () => screen.getByRole<HTMLInputElement>('textbox');
  const submit = (value: string) => {
    fireEvent.change(field(), { target: { value } });
    fireEvent.submit(field().closest('form')!);
  };

  it('adds typed tags like the book form and gives them to new books', async () => {
    const { stores } = renderRoutes(['/settings/default-tags']);
    await screen.findByTestId('route-settings-default-tags');
    expect(field().maxLength).toBe(99);
    expect(screen.getByLabelText('Add new default tag:')).toBe(field());
    submit('  sci|fi ');
    expect(field().value).toBe('');
    expect(screen.getByRole('status').textContent).toBe('Tag scifi added');
    submit('scifi'); // already there: kept, not toggled off
    submit('  | ');
    submit('owned');
    expect(stores.defaultTags.getState().tags).toEqual(['scifi', 'owned']);
    expect(newBookDefaults(stores, null).tags).toEqual(['scifi', 'owned']);
  });

  it('toggles library tags and keeps the focus on a chip', async () => {
    const { stores } = renderRoutes(['/settings/default-tags']);
    await screen.findByTestId('route-settings-default-tags');
    act(() => {
      stores.library.setState({ tags: ['classic', 'owned'] });
      stores.defaultTags.getState().updateTag('mine');
    });
    // Waits: the screen can be in the DOM a moment before React has subscribed to the stores.
    await waitFor(() =>
      expect(chips()).toEqual([
        ['mine', 'true'],
        ['classic', 'false'],
        ['owned', 'false'],
      ]),
    );
    const group = screen.getByRole('group', { name: 'Default tags for new books' });
    const chip = (name: string) => within(group).getByRole('button', { name });
    fireEvent.click(chip('owned'));
    expect(chips()).toEqual([
      ['mine', 'true'],
      ['owned', 'true'],
      ['classic', 'false'],
    ]);
    expect(document.activeElement).toBe(chip('owned'));
    // No book has "mine", so its chip goes and the next one takes the focus.
    fireEvent.click(chip('mine'));
    expect(screen.getByRole('status').textContent).toBe('Tag mine removed');
    expect(document.activeElement).toBe(chip('owned'));
    fireEvent.click(chip('owned'));
    expect(stores.defaultTags.getState().tags).toEqual([]);
    expect(document.activeElement).toBe(chip('owned'));
  });
});
