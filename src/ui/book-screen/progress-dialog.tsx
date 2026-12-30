// Asks for the page or the percentage the reader has reached. Loaded when it is first opened.
import { Alert, Button, TextField, ToggleButton, ToggleButtonGroup } from '@mui/material';
import { useRef, useState, type FormEvent } from 'react';
import { t } from '../../core/i18n/en';
import { tp } from '../../core/i18n/progress';
import { currentRun, readingPosition } from '../../logic/progress';
import type { Book } from '../../model/book';
import { ResponsiveSheet } from '../app-shell/responsive-sheet';
import { positionText } from '../common/position-text';
import { isolate } from '../common/rtl';
import { useOpenEditor } from '../common/use-open-editor';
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
  onSave: (now: ProgressNow, seen: Book['progress'], atEnd: boolean) => Promise<boolean | Book>;
}) {
  useOpenEditor();
  /** The progress that the reader knows of: as the dialog was opened, or as it has said since. */
  const [seen, setSeen] = useState(book.progress);
  const [meanwhile, setMeanwhile] = useState<Book | null>(null);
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
    const atEnd = value === max && (unit === 'percent' || pages !== null);
    const answer = await onSave({ unit, value }, seen, atEnd);
    if (typeof answer === 'object') {
      setSeen(answer.progress);
      setMeanwhile(answer);
    }
    setSaving(false);
  };

  const place = meanwhile && readingPosition(meanwhile);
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
        {meanwhile ? (
          <Alert severity="warning" sx={{ mb: 2, overflowWrap: 'anywhere' }}>
            {tp('bookshelf_progress_meanwhile', [
              place ? isolate(positionText(place, meanwhile.pages)) : '–',
            ])}
          </Alert>
        ) : null}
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
