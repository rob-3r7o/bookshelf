// Writes or changes a quote. Loaded when it is first opened. A passage takes a while to type, so
// closing with changes asks first, and so does leaving the page.
import { Button, Stack, TextField } from '@mui/material';
import { useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { useLocation, type Blocker } from 'react-router';
import { t } from '../../core/i18n/en';
import { QUOTE_MAX_LENGTH, type Quote } from '../../model/quote';
import { ResponsiveSheet } from '../app-shell/responsive-sheet';
import { UnsavedChangesDialog } from '../app-shell/unsaved-changes-dialog';
import { useUnsavedChangesGuard } from '../app-shell/use-unsaved-changes';
import { useOpenEditor } from '../common/use-open-editor';

export function QuoteDialog({
  quote,
  onClose,
  onSave,
  onDelete,
}: {
  /** Null for a new one. */
  quote: Quote | null;
  onClose: () => void;
  onSave: (text: string, page: number | null) => Promise<void>;
  onDelete?: ((event: MouseEvent) => Promise<void>) | undefined;
}) {
  const before = { text: quote?.text ?? '', page: quote?.page == null ? '' : String(quote.page) };
  useOpenEditor();
  const [text, setText] = useState(before.text);
  const [page, setPage] = useState(before.page);
  const [empty, setEmpty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [asking, setAsking] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const location = useLocation();
  const changed = text !== before.text || page !== before.page;
  const guard = useUnsavedChangesGuard(changed);

  const close = () => {
    if (saving) return;
    if (changed) setAsking(true);
    else onClose();
  };
  /** The question of the forms, for closing the dialog instead of leaving the page. */
  const closing: Blocker = {
    state: 'blocked',
    location,
    reset: () => setAsking(false),
    proceed: onClose,
  };

  const run = async (work: () => Promise<void>) => {
    if (saving) return;
    setSaving(true);
    await work();
    setSaving(false);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const words = text.trim();
    if (words === '') {
      setEmpty(true);
      field.current?.focus();
      return;
    }
    void run(() => onSave(words, page === '' ? null : Number(page)));
  };

  return (
    <>
      <ResponsiveSheet
        open
        onClose={close}
        title={t(quote === null ? 'bookshelf_quote_add' : 'bookshelf_quote_edit')}
        data-testid="quote-dialog"
        actions={
          <>
            {onDelete ? (
              <Button
                color="error"
                disabled={saving}
                onClick={(event) => void run(() => onDelete(event))}
                sx={{ mr: 'auto' }}
              >
                {t('bookshelf_quote_delete')}
              </Button>
            ) : null}
            <Button onClick={close} disabled={saving}>
              {t('cancel')}
            </Button>
            <Button variant="contained" type="submit" form="quote-form" disabled={saving}>
              {t('save')}
            </Button>
          </>
        }
      >
        <Stack
          component="form"
          id="quote-form"
          onSubmit={submit}
          noValidate
          spacing={2}
          sx={{ pt: 1 }}
        >
          <TextField
            autoFocus
            fullWidth
            multiline
            minRows={4}
            maxRows={12}
            inputRef={field}
            label={t('bookshelf_quote_text')}
            value={text}
            error={empty}
            helperText={
              empty ? (
                t('bookshelf_quote_empty')
              ) : (
                // As under the long texts of the book form: what is over the limit is cut off.
                <bdi>
                  {text.length} / {QUOTE_MAX_LENGTH}
                </bdi>
              )
            }
            onChange={(event) => {
              setText(event.target.value);
              setEmpty(false);
            }}
            onKeyDown={(event) => {
              // As in the book form.
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) submit(event);
            }}
            slotProps={{
              htmlInput: { maxLength: QUOTE_MAX_LENGTH, dir: 'auto' },
              formHelperText: { sx: { textAlign: empty ? undefined : 'end' } },
            }}
          />
          <TextField
            label={t('bookshelf_quote_page')}
            value={page}
            onChange={(event) => setPage(event.target.value.replace(/\D/g, ''))}
            slotProps={{ htmlInput: { inputMode: 'numeric', dir: 'ltr', maxLength: 6 } }}
          />
        </Stack>
      </ResponsiveSheet>
      <UnsavedChangesDialog blocker={asking ? closing : guard.blocker} />
    </>
  );
}
