// The quotes of the book, with the buttons that add and change them (plans/phase-9.md contract 6).
import EditIcon from '@mui/icons-material/Edit';
import { Box, Button, Divider, IconButton, Tooltip, Typography } from '@mui/material';
import { lazy, Suspense, useEffect, useId, useRef, useState, type MouseEvent } from 'react';
import { t } from '../../core/i18n/en';
import {
  addQuote,
  changeQuote,
  indexOfQuote,
  removeQuote,
  restoreQuote,
} from '../../logic/actions/book-actions';
import type { Book } from '../../model/book';
import type { Quote } from '../../model/quote';
import { DialogLoadError, loadScreen } from '../app-shell/screen-load-error';
import { useSnackbar } from '../app-shell/snackbar-context';
import { useRepository } from '../app-shell/use-repository';
import { QuoteText } from '../common/quote-text';
import { bs } from './strings';

// Gone after an update of the app: the page is then loaded again, as for a screen.
const QuoteDialog = lazy(async () => ({
  default: (await loadScreen(() => import('./quote-dialog'), DialogLoadError)).QuoteDialog,
}));

export function QuotesCard({ book }: { book: Book }) {
  const repo = useRepository();
  const { notify } = useSnackbar();
  const id = book.id!;
  /** `null`: a new one. */
  const [editing, setEditing] = useState<{ quote: Quote | null } | null>(null);
  const add = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const textId = useId();

  /**
   * What takes the focus once the dialog is gone: the button that was used goes away with a deleted
   * quote ("Add quote" is next to the message with "Undo"), or with that message (the quote that
   * is back).
   */
  const focusNext = useRef<{ to: 'add' | Quote; preventScroll: boolean } | null>(null);
  useEffect(() => {
    if (focusNext.current === null || editing !== null) return;
    const { to, preventScroll } = focusNext.current;
    const button =
      to === 'add' ? add.current : list.current?.querySelectorAll('button')[indexOfQuote(book, to)];
    if (!button) return; // not back yet
    focusNext.current = null;
    // Not at once: the closed dialog has just given the focus back to its own button, and Safari
    // scrolls a moment after that to whatever has the focus by then, also with `preventScroll`.
    setTimeout(() => button.focus({ preventScroll }));
  });

  /** False when it could not be saved; the reader has been told. */
  const attempt = async (write: () => Promise<boolean>): Promise<boolean> => {
    try {
      if (await write()) return true;
    } catch (error) {
      console.error('Saving a quote failed', error);
    }
    notify(bs('actionFailed'));
    return false;
  };

  const save = async (text: string, page: number | null) => {
    const old = editing?.quote ?? null;
    const saved = await attempt(() =>
      old === null
        ? addQuote(repo, id, { text, page, added: new Date().toISOString() })
        : changeQuote(repo, id, old, { ...old, text, page }),
    );
    if (saved) setEditing(null);
  };

  const remove = async (event: MouseEvent) => {
    const quote = editing?.quote;
    if (!quote) return;
    const index = indexOfQuote(book, quote);
    if (!(await attempt(() => removeQuote(repo, id, quote)))) return;
    // After a tap or a click (they have a click count) a long list stays at its place.
    focusNext.current = { to: 'add', preventScroll: event.detail > 0 };
    setEditing(null);
    notify(t('bookshelf_quote_deleted'), {
      action: {
        label: t('bookshelf_undo'),
        onClick: () => {
          focusNext.current = { to: quote, preventScroll: false };
          void attempt(() => restoreQuote(repo, id, quote, index));
        },
      },
    });
  };

  return (
    <Box data-testid="quotes-card">
      <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 'bold' }}>
        {t('bookshelf_quotes')}
      </Typography>
      <Divider sx={{ mb: 1 }} />
      {book.quotes.length > 0 ? (
        <Box
          component="ul"
          ref={list}
          sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 2 }}
        >
          {book.quotes.map((quote, i) => (
            <Box
              component="li"
              key={`${quote.added}:${i}`}
              data-testid="quote"
              sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}
            >
              <Box id={`${textId}-${i}`} sx={{ flex: 1, minWidth: 0 }}>
                <QuoteText quote={quote} />
              </Box>
              <Tooltip title={t('bookshelf_quote_edit')}>
                <IconButton
                  size="small"
                  aria-label={t('bookshelf_quote_edit')}
                  aria-describedby={`${textId}-${i}`}
                  onClick={() => setEditing({ quote })}
                >
                  <EditIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            </Box>
          ))}
        </Box>
      ) : null}
      <Button
        ref={add}
        onClick={() => setEditing({ quote: null })}
        sx={{ mt: 0.5, ml: -1 }}
        data-testid="add-quote"
      >
        {t('bookshelf_quote_add')}
      </Button>
      {editing ? (
        <Suspense fallback={null}>
          <QuoteDialog
            quote={editing.quote}
            onClose={() => setEditing(null)}
            onSave={save}
            onDelete={editing.quote === null ? undefined : remove}
          />
        </Suspense>
      ) : null}
    </Box>
  );
}
