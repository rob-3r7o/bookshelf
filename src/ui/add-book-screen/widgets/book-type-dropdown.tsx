// Port of lib/ui/add_book_screen/widgets/book_type_dropdown.dart: the book format, with an icon
// that follows the choice. Dart mapped the translated label back to the enum; the value here is
// the enum itself.
import HeadphonesIcon from '@mui/icons-material/Headphones';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import TabletMacIcon from '@mui/icons-material/TabletMac';
import { InputAdornment, MenuItem, TextField } from '@mui/material';
import type { ReactElement } from 'react';
import { BookFormat } from '../../../core/constants/enums/book-format';
import { t, type StringKey } from '../../../core/i18n/en';

const FORMATS: readonly { format: BookFormat; label: StringKey; icon: ReactElement }[] = [
  { format: BookFormat.paperback, label: 'book_format_paperback', icon: <MenuBookIcon /> },
  { format: BookFormat.hardcover, label: 'book_format_hardcover', icon: <MenuBookIcon /> },
  { format: BookFormat.ebook, label: 'book_format_ebook', icon: <TabletMacIcon /> },
  { format: BookFormat.audiobook, label: 'book_format_audiobook', icon: <HeadphonesIcon /> },
];

export function BookTypeDropdown({
  format,
  onChange,
  readOnly = false,
}: {
  format: BookFormat;
  onChange: (format: BookFormat) => void;
  readOnly?: boolean;
}) {
  const current = FORMATS.find((f) => f.format === format) ?? FORMATS[0]!;
  return (
    <TextField
      select
      fullWidth
      variant="filled"
      label={t('book_format')}
      value={format}
      data-testid="format-select"
      onChange={(event) => onChange(Number(event.target.value) as BookFormat)}
      slotProps={{
        input: {
          disableUnderline: true,
          readOnly,
          sx: { borderRadius: 3 },
          startAdornment: (
            <InputAdornment position="start" sx={{ color: 'primary.main' }}>
              {current.icon}
            </InputAdornment>
          ),
        },
        select: { open: readOnly ? false : undefined },
      }}
    >
      {FORMATS.map((f) => (
        <MenuItem key={f.format} value={f.format}>
          {t(f.label)}
        </MenuItem>
      ))}
    </TextField>
  );
}
