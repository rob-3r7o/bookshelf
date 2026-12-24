// Asks for the page or the percentage the reader has reached. Loaded when it is first opened.
import { Button, TextField, ToggleButton, ToggleButtonGroup } from '@mui/material';
import { useRef, useState, type FormEvent } from 'react';
import { t } from '../../core/i18n/en';
import { currentRun, readingPosition } from '../../logic/progress';
import type { Book } from '../../model/book';
import { ResponsiveSheet } from '../app-shell/responsive-sheet';
import type { ProgressNow } from './reading-progress';

/** More pages than any book has, for a book whose pages are not known. */
const MAX_PAGE = 999_999;

export function ProgressDialog({
  book,
  onClose,
  onSave,
}: {
  book: Book;
  onClose: () => void;
  onSave: (now: ProgressNow, atEnd: boolean) => Promise<void>;
}) {
  const last = currentRun(book).at(-1);
  const [unit, setUnit] = useState<ProgressNow['unit']>(
    last?.unit === 'percent' || (!last && book.pages === null) ? 'percent' : 'page',
  );
  const [text, setText] = useState(last ? String(last.value) : '');
  const [invalid, setInvalid] = useState(false);
  const [saving, setSaving] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const pages = book.pages !== null && book.pages > 0 ? book.pages : null;
  const max = unit === 'percent' ? 100 : (pages ?? MAX_PAGE);

  /** The same place in the other unit, when the book's pages are known. */
  const changeUnit = (next: ProgressNow['unit'] | null) => {
    if (next === null || next === unit) return;
    const position = readingPosition(book);
    setUnit(next);
    setInvalid(false);
    if (last?.unit === next) setText(String(last.value));
    else if (next === 'percent') setText(position?.percent != null ? String(position.percent) : '');
    else
      setText(
        pages !== null && position?.percent != null
          ? String(Math.round((position.percent * pages) / 100))
          : '',
      );
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const value = /^\d{1,6}$/.test(text.trim()) ? Number(text.trim()) : NaN;
    if (!(value <= max)) {
      setInvalid(true);
      field.current?.focus();
      return;
    }
    setSaving(true);
    await onSave({ unit, value }, value === max && (unit === 'percent' || pages !== null));
    setSaving(false);
  };

  return (
    <ResponsiveSheet
      open
      onClose={saving ? () => undefined : onClose}
      title={t('bookshelf_progress_title')}
      maxWidth="xs"
      data-testid="progress-dialog"
      actions={
        <>
          <Button onClick={onClose} disabled={saving}>
            {t('cancel')}
          </Button>
          <Button variant="contained" type="submit" form="progress-form">
            {t('save')}
          </Button>
        </>
      }
    >
      <form id="progress-form" onSubmit={(event) => void submit(event)} noValidate>
        <ToggleButtonGroup
          exclusive
          fullWidth
          color="primary"
          value={unit}
          onChange={(_, next: ProgressNow['unit'] | null) => changeUnit(next)}
          aria-label={t('bookshelf_progress_unit')}
          // One below the other when large text leaves no room side by side.
          sx={{
            mb: 2,
            mt: 0.5,
            flexWrap: 'wrap',
            '& > button': { flex: '1 0 auto', width: 'auto' },
          }}
        >
          <ToggleButton value="page">{t('bookshelf_progress_unit_page')}</ToggleButton>
          <ToggleButton value="percent">{t('bookshelf_progress_unit_percent')}</ToggleButton>
        </ToggleButtonGroup>
        <TextField
          autoFocus
          fullWidth
          inputRef={field}
          label={t(
            unit === 'page' ? 'bookshelf_progress_page_label' : 'bookshelf_progress_percent_label',
          )}
          value={text}
          error={invalid}
          helperText={
            invalid || unit === 'percent' || pages !== null
              ? t('bookshelf_progress_range', [max])
              : undefined
          }
          onFocus={(event) => event.target.select()}
          onChange={(event) => {
            setText(event.target.value);
            setInvalid(false);
          }}
          slotProps={{ htmlInput: { inputMode: 'numeric', dir: 'ltr', maxLength: 6 } }}
        />
      </form>
    </ResponsiveSheet>
  );
}
