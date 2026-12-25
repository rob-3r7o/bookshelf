// "For later" and "Not interested", with their messages and Undo (plans/phase-10.md contract 9). The
// cards take what they show from the library and from the hidden books, so nothing here has to tell
// them. No Dart counterpart.
import { useMemo } from 'react';
import { flushSync } from 'react-dom';
import { td } from '../../core/i18n/discover';
import { t } from '../../core/i18n/en';
import { addForLater, addSuggestionDeps, undoAdd } from '../../logic/discover/add-suggestion';
import type { DiscoverBook, HiddenBook } from '../../logic/discover/contract';
import { useAppLibrary, useAppStores } from '../app-shell/app-stores';
import { useSnackbar } from '../app-shell/snackbar-context';
import { isolate } from '../common/rtl';

/** Long enough to read a title, and to reach Undo with the keyboard. */
const MESSAGE_MS = 8000;

export interface SuggestionActions {
  /** Puts the book on the list for later; `onUndo` runs when it was taken back. */
  add(
    book: DiscoverBook,
    opts?: { description?: string | null; onUndo?: () => void },
  ): Promise<void>;
  /** Never suggested again, unless the reader takes it back; `onUndo` runs after that. */
  hide(book: HiddenBook, onUndo?: () => void): void;
  /** The opposite. */
  show(book: HiddenBook, onUndo?: () => void): void;
}

export function useSuggestionActions(): SuggestionActions {
  const app = useAppStores();
  const lib = useAppLibrary();
  const { notify } = useSnackbar();

  return useMemo(() => {
    const deps = addSuggestionDeps(app, lib);
    const failed = (error: unknown) => {
      console.error('Discover: the change was not saved', error);
      notify(t('bookshelf_action_failed'), { replace: true });
    };
    const undo = async (id: number, onUndo?: () => void) => {
      try {
        const result = await undoAdd(id, deps);
        if (result === 'changed')
          notify(td('bookshelf_discover_undo_changed'), { replace: true, durationMs: MESSAGE_MS });
        else onUndo?.();
      } catch (error) {
        failed(error);
      }
    };
    const prefs = app.discoverPrefs.getState();
    return {
      async add(book, { description = null, onUndo } = {}) {
        try {
          const result = await addForLater(book, deps, { description });
          const title = isolate(book.title);
          if (result.kind === 'present')
            notify(td('bookshelf_discover_present', [title]), { replace: true });
          else
            notify(td('bookshelf_discover_added', [title]), {
              replace: true,
              durationMs: MESSAGE_MS,
              action: {
                label: t('bookshelf_undo'),
                onClick: () => void undo(result.id, onUndo),
              },
            });
        } catch (error) {
          failed(error);
        }
      },
      hide({ key, title, author }, onUndo) {
        prefs.hide({ key, title, author });
        notify(td('bookshelf_discover_hidden', [isolate(title)]), {
          replace: true,
          durationMs: MESSAGE_MS,
          action: {
            label: t('bookshelf_undo'),
            onClick: () => {
              // The book is on the page again before the focus goes to it.
              flushSync(() => prefs.unhide(key));
              onUndo?.();
            },
          },
        });
      },
      show({ key, title, author }, onUndo) {
        prefs.unhide(key);
        notify(td('bookshelf_discover_shown_again', [isolate(title)]), {
          replace: true,
          durationMs: MESSAGE_MS,
          action: {
            label: t('bookshelf_undo'),
            onClick: () => {
              flushSync(() => prefs.hide({ key, title, author }));
              onUndo?.();
            },
          },
        });
      },
    };
  }, [app, lib, notify]);
}
