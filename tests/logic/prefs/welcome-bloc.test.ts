// P5B-6: what the welcome screen's store keeps, in Dart's shape.
import { describe, expect, it } from 'vitest';
import { createWelcomeBloc } from '../../../src/logic/bloc/welcome-bloc/welcome-bloc';
import { prefKey } from '../../../src/logic/persist';

function memory(initial?: string) {
  const items = new Map(initial === undefined ? [] : [[prefKey('WelcomeBloc'), initial]]);
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}
const bloc = (storage: ReturnType<typeof memory>) =>
  createWelcomeBloc({ storage, warn: () => undefined });

describe('welcome bloc', () => {
  it('shows the welcome until it is dismissed, also after a restart', () => {
    const storage = memory();
    const store = bloc(storage);
    expect(store.getState().showWelcome).toBe(true);
    expect(storage.items.size).toBe(0);
    store.getState().dismiss();
    expect(store.getState().showWelcome).toBe(false);
    expect(storage.items.get(prefKey('WelcomeBloc'))).toBe('{"show_welcome_screen":false}');
    expect(bloc(storage).getState().showWelcome).toBe(false);
  });

  it.each([
    ['{"show_welcome_screen":false}', false],
    ['{"show_welcome_screen":true}', true],
    ['{}', true],
    ['{"show_welcome_screen":"no"}', true],
    ['[]', true],
    ['not json', true],
  ])('reads %s', (stored, show) => {
    expect(bloc(memory(stored)).getState().showWelcome).toBe(show);
  });
});
