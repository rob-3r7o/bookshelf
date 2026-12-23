// Port of lib/ui/add_book_screen/widgets/set_date_button.dart and of the date pickers of
// lib/ui/add_book_screen/widgets/reading_row.dart (the iOS-only
// lib/ui/add_book_screen/widgets/cupertino_date_picker_bottom_sheet.dart is not needed): a date
// field with a clear button. The browser's own date input is the picker (decision 9, see
// ../reading-dates.ts), so phones show their native picker and desktops a typed field with a
// calendar popup.
import ClearIcon from '@mui/icons-material/Clear';
import { IconButton, InputAdornment, TextField } from '@mui/material';
import type { ReactElement } from 'react';
import type { DartDateTime } from '../../../model/dart-date-time';
import { fromDateInputValue, toDateInputValue } from '../reading-dates';
import { fieldOf, focusAfter } from '../../common/focus-after';
import { ab } from '../strings';

export function SetDateButton({
  label,
  date,
  onChange,
  icon,
  error,
  helperText,
  readOnly = false,
  testId,
}: {
  label: string;
  date: DartDateTime | null;
  onChange: (date: DartDateTime | null) => void;
  icon: ReactElement;
  error?: boolean;
  helperText?: string;
  readOnly?: boolean;
  testId?: string;
}) {
  return (
    <TextField
      type="date"
      label={label}
      variant="filled"
      fullWidth
      value={toDateInputValue(date)}
      error={error}
      helperText={helperText}
      data-testid={testId}
      onChange={(event) => onChange(fromDateInputValue(event.target.value, date))}
      slotProps={{
        inputLabel: { shrink: true },
        input: {
          disableUnderline: true,
          readOnly,
          sx: { borderRadius: 3 },
          startAdornment: (
            <InputAdornment position="start" sx={{ color: 'primary.main' }}>
              {icon}
            </InputAdornment>
          ),
          endAdornment:
            date !== null && !readOnly ? (
              <InputAdornment position="end">
                <IconButton
                  size="small"
                  edge="end"
                  aria-label={ab('bookshelf_clear_named', [label])}
                  onClick={(e) => {
                    const field = fieldOf(e.currentTarget);
                    onChange(null);
                    focusAfter(e, field);
                  }}
                >
                  <ClearIcon fontSize="small" />
                </IconButton>
              </InputAdornment>
            ) : undefined,
        },
      }}
    />
  );
}
