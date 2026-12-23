// Port of lib/logic/bloc/welcome_bloc/welcome_bloc.dart, lib/logic/bloc/welcome_bloc/welcome_state.dart
// and lib/logic/bloc/welcome_bloc/welcome_event.dart (persisted as 'WelcomeBloc').
import { createStore, type StoreApi } from 'zustand/vanilla';
import { isRecord, optBool, prefPersistence, type PrefOptions } from '../../persist';

export interface WelcomeState {
  /** False once the welcome screen was dismissed; it is never turned on again. */
  showWelcome: boolean;
  /** Dart `ChangeWelcomeEvent(showWelcome: false)`. */
  dismiss(): void;
}

export function createWelcomeBloc(opts?: PrefOptions): StoreApi<WelcomeState> {
  const persist = prefPersistence<boolean>(
    'WelcomeBloc',
    {
      fromJson: (json) => (isRecord(json) ? optBool(json, 'show_welcome_screen', true) : null),
      toJson: (show) => ({ show_welcome_screen: show }),
    },
    opts,
  );
  return createStore<WelcomeState>((set) => ({
    showWelcome: persist.load() ?? true,
    dismiss() {
      set({ showWelcome: false });
      persist.save(false);
    },
  }));
}
