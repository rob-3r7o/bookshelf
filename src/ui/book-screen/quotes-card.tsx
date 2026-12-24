// The quotes of the book, with the buttons that add and change them (plans/phase-9.md contract 6).
import EditIcon from '@mui/icons-material/Edit';
import { Box, Button, Divider, IconButton, Tooltip, Typography } from '@mui/material';
import { lazy, Suspense, useRef, useState } from 'react';
import { t } from '../../core/i18n/en';
import { addQuote, changeQuote, removeQuote, restoreQuote } from '../../logic/actions/book-actions';
import type { Book } from '../../model/book';
import type { Quote } from '../../model/quote';
import { useSnackbar } from '../app-shell/snackbar-context';
import { useRepository } from '../app-shell/use-repository';
import { QuoteText } from '../common/quote-text';
import { bs } from './strings';

const QuoteDialog = lazy(async () => ({ default: (await import('./quote-dialog')).QuoteDialog }));

export function QuotesCard({ book }: { book: Book }) {
  const repo = useRepository();
  const { notify } = useSnackbar();
  const id = book.id!;
  /** `null`: a new one. */
  const [editing, setEditing] = useState<{ quote: Quote | null } | null>(null);
  const add = useRef<HTMLButtonElement>(null);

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

  const remove = async () => {
    const quote = editing?.quote;
    if (!quote) return;
    const index = book.quotes.indexOf(quote);
    if (!(await attempt(() => removeQuote(repo, id, quote)))) return;
    setEditing(null);
    // Its own button went away with it.
    requestAnimationFrame(() => add.current?.focus());
    notify(t('bookshelf_quote_deleted'), {
      action: {
        label: t('bookshelf_undo'),
        onClick: () => void attempt(() => restoreQuote(repo, id, quote, index)),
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
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 2 }}>
          {book.quotes.map((quote, i) => (
            <Box
              component="li"
              key={`${quote.added}:${i}`}
              data-testid="quote"
              sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}
            >
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <QuoteText quote={quote} />
              </Box>
              <Tooltip title={t('bookshelf_quote_edit')}>
                <IconButton
                  size="small"
                  aria-label={t('bookshelf_quote_edit')}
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
