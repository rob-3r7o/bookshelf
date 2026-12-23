// Port of lib/ui/add_book_screen/widgets/reading_time_field.dart: the "custom reading time"
// button of a reading. It shows the time (Dart's `ReadingTime.toString`, via `format()`), opens a
// dialog with days, hours and minutes, and has an X that clears it.
// As in Dart, an all-zero (or empty) input stores nothing: it can neither set a zero time nor
// clear an existing one (the X clears).
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import CloseIcon from '@mui/icons-material/Close';
import { Box, Button, IconButton, TextField } from '@mui/material';
import { useId, useState } from 'react';
import { t } from '../../../core/i18n/en';
import type { ReadingTime } from '../../../model/reading-time';
import { readingTimeFromInput } from '../reading-time-input';
import { ResponsiveSheet } from '../../app-shell/responsive-sheet';
import { focusAfter } from '../../common/focus-after';
import { ab } from '../strings';

const digits = (text: string, max: number) => text.replace(/\D/g, '').slice(0, max);

export function ReadingTimeField({
  time,
  onChange,
  readOnly = false,
}: {
  time: ReadingTime | null;
  onChange: (time: ReadingTime | null) => void;
  readOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const formId = useId();
  const [days, setDays] = useState('');
  const [hours, setHours] = useState('');
  const [minutes, setMinutes] = useState('');

  const openDialog = () => {
    // The dialog starts from the stored time (Dart's controllers did too).
    setDays(time ? String(time.days) : '');
    setHours(time ? String(time.hours) : '');
    setMinutes(time ? String(time.minutes) : '');
    setOpen(true);
  };
  const submit = () => {
    const next = readingTimeFromInput(days, hours, minutes);
    if (next !== null) onChange(next);
    setOpen(false);
  };

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', bgcolor: 'action.hover', borderRadius: 3 }}>
      <Button
        fullWidth
        disabled={readOnly}
        onClick={openDialog}
        startIcon={<AccessTimeIcon />}
        data-testid="reading-time-button"
        sx={{
          justifyContent: 'flex-start',
          minHeight: 56,
          px: 2,
          color: 'text.primary',
          textAlign: 'start',
          borderRadius: 3,
        }}
      >
        {time ? time.format() : t('set_custom_reading_time')}
      </Button>
      {time && !readOnly ? (
        <IconButton
          aria-label={ab('bookshelf_clear_reading_time')}
          onClick={(e) => {
            const field = e.currentTarget.previousElementSibling as HTMLElement | null;
            onChange(null);
            focusAfter(e, field);
          }}
          sx={{ mr: 0.5 }}
        >
          <CloseIcon />
        </IconButton>
      ) : null}
      <ResponsiveSheet
        open={open}
        onClose={() => setOpen(false)}
        title={t('set_custom_reading_time')}
        maxWidth="xs"
        data-testid="reading-time-dialog"
        actions={
          <>
            <Button onClick={() => setOpen(false)}>{t('cancel')}</Button>
            <Button type="submit" form={formId} variant="contained">
              {t('ok')}
            </Button>
          </>
        }
      >
        <Box
          component="form"
          id={formId}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
          sx={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: 1.5,
            py: 1,
          }}
        >
          <TextField
            autoFocus
            label={t('day.set_custom_time_title')}
            value={days}
            onChange={(e) => setDays(digits(e.target.value, 5))}
            slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 5, dir: 'ltr' } }}
          />
          <TextField
            label={t('hour.set_custom_time_title')}
            value={hours}
            onChange={(e) => setHours(digits(e.target.value, 2))}
            slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 2, dir: 'ltr' } }}
          />
          <TextField
            label={t('minute.set_custom_time_title')}
            value={minutes}
            onChange={(e) => setMinutes(digits(e.target.value, 2))}
            slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 2, dir: 'ltr' } }}
          />
        </Box>
      </ResponsiveSheet>
    </Box>
  );
}
