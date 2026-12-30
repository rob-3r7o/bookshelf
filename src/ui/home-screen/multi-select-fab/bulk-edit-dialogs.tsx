// Port of the sheets and dialogs of lib/ui/home_screen/widgets/multi_select_fab.dart: change the
// format, publisher or author of the selected books, and the delete confirmation. When some
// selected books are not visible (other list or filtered out), the dialogs say that they are
// changed too: actions always apply to the whole selection.
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Radio,
  RadioGroup,
  TextField,
} from '@mui/material';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { BookFormat } from '../../../core/constants/enums/book-format';
import { t, type StringKey } from '../../../core/i18n/en';
import { ResponsiveSheet } from '../../app-shell/responsive-sheet';
import { normalizeBulkText, type BulkTextKind } from './bulk-edit';

const FORMATS: [BookFormat, StringKey][] = [
  [BookFormat.paperback, 'book_format_paperback'],
  [BookFormat.hardcover, 'book_format_hardcover'],
  [BookFormat.ebook, 'book_format_ebook'],
  [BookFormat.audiobook, 'book_format_audiobook'],
];

export function HiddenNote({ hidden }: { hidden: number }) {
  if (hidden <= 0) return null;
  return (
    <Alert severity="info" sx={{ mb: 2 }} data-testid="bulk-hidden-note">
      {t('bookshelf_bulk_hidden_note', [hidden])}
    </Alert>
  );
}

function Notes({ hidden, note }: Pick<DialogProps, 'hidden' | 'note'>) {
  return (
    <>
      <HiddenNote hidden={hidden} />
      {note && (
        <Alert severity="warning" sx={{ mb: 2, overflowWrap: 'anywhere' }}>
          {note}
        </Alert>
      )}
    </>
  );
}

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  onClosed: () => void;
  hidden: number;
  /** Why nothing was written the last time. */
  note?: string | undefined;
  /** True while the write is running: the buttons wait and the dialog cannot be dismissed. */
  busy: boolean;
}

export function BulkFormatDialog({
  open,
  onClose,
  onClosed,
  hidden,
  note,
  busy,
  onSubmit,
}: DialogProps & { onSubmit: (format: BookFormat) => void }) {
  const [format, setFormat] = useState<BookFormat>(BookFormat.paperback);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy) onSubmit(format);
  };
  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      onClosed={onClosed}
      title={t('change_book_format')}
      data-testid="bulk-format-dialog"
      actions={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t('cancel')}
          </Button>
          <Button variant="contained" type="submit" form="bulk-format-form" disabled={busy}>
            {t('save')}
          </Button>
        </>
      }
    >
      <form id="bulk-format-form" onSubmit={submit}>
        <Notes hidden={hidden} note={note} />
        <RadioGroup
          aria-label={t('book_format')}
          value={String(format)}
          onChange={(e) => setFormat(Number(e.target.value) as BookFormat)}
        >
          {FORMATS.map(([value, label], i) => (
            <FormControlLabel
              key={value}
              value={String(value)}
              control={<Radio autoFocus={i === 0} />}
              label={t(label)}
            />
          ))}
        </RadioGroup>
      </form>
    </ResponsiveSheet>
  );
}

const TEXTS: Record<BulkTextKind, Record<'title' | 'label' | 'empty', StringKey>> = {
  author: { title: 'change_books_author', label: 'enter_author', empty: 'author_cannot_be_empty' },
  publisher: {
    title: 'change_books_publisher',
    label: 'enter_publisher',
    empty: 'bookshelf_publisher_cannot_be_empty',
  },
  series: {
    title: 'bookshelf_series_change',
    label: 'bookshelf_series_enter',
    empty: 'bookshelf_series_cannot_be_empty',
  },
};

export function BulkTextDialog({
  open,
  onClose,
  onClosed,
  hidden,
  note,
  busy,
  kind,
  onSubmit,
}: DialogProps & { kind: BulkTextKind; onSubmit: (value: string) => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const texts = TEXTS[kind];
  const title = t(texts.title);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const value = normalizeBulkText(text);
    if (value === null) {
      setError(t(texts.empty)); // nothing is written
      field.current?.focus();
      return;
    }
    onSubmit(value);
  };
  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      onClosed={onClosed}
      title={title}
      data-testid={`bulk-${kind}-dialog`}
      actions={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t('cancel')}
          </Button>
          <Button variant="contained" type="submit" form={`bulk-${kind}-form`} disabled={busy}>
            {t('save')}
          </Button>
        </>
      }
    >
      {/* The room for the field's label, which stands on its border. */}
      <Box component="form" id={`bulk-${kind}-form`} onSubmit={submit} noValidate sx={{ pt: 1 }}>
        <Notes hidden={hidden} note={note} />
        <TextField
          autoFocus
          fullWidth
          inputRef={field}
          label={t(texts.label)}
          value={text}
          error={error !== null}
          helperText={error ?? undefined}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          slotProps={{ htmlInput: { maxLength: 255 } }}
        />
      </Box>
    </ResponsiveSheet>
  );
}

export function BulkDeleteDialog({
  open,
  onClose,
  onClosed,
  hidden,
  busy,
  onConfirm,
}: DialogProps & { onConfirm: () => void }): ReactNode {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      slotProps={{ transition: { onExited: onClosed } }}
      aria-labelledby="bulk-delete-title"
      data-testid="bulk-delete-dialog"
    >
      <DialogTitle id="bulk-delete-title">{t('delete_books_question')}</DialogTitle>
      {hidden > 0 ? (
        <DialogContent>
          <HiddenNote hidden={hidden} />
        </DialogContent>
      ) : null}
      <DialogActions sx={{ justifyContent: 'space-between', px: 3, pb: 2 }}>
        <Button autoFocus variant="outlined" onClick={onClose} disabled={busy}>
          {t('no')}
        </Button>
        <Button color="error" variant="contained" disabled={busy} onClick={onConfirm}>
          {t('yes')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
