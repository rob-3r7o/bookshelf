// Part of the port of lib/ui/home_screen/widgets/sort_bottom_sheet.dart: a row of chips to choose
// from (lib/ui/books_screen/widgets/tag_filter_chip.dart and year_filter_chip.dart).
import { Box, Chip, Typography } from '@mui/material';
import { useId, type ReactNode } from 'react';
import { t } from '../../../core/i18n/en';

export interface StripChip {
  value: string;
  label: string;
  selected: boolean;
}

export function ChipStrip({
  label,
  chips,
  onToggle,
  all,
  search,
  testId,
}: {
  label: string;
  chips: readonly StripChip[];
  onToggle: (value: string, selected: boolean) => void;
  /** The chip that chooses all of them, or none. */
  all?: { selected: boolean; onToggle: () => void };
  /** A field to look for chips. */
  search?: ReactNode;
  testId: string;
}) {
  const id = useId();
  return (
    <Box component="section" aria-labelledby={id} data-testid={testId}>
      <Typography id={id} component="h3" sx={{ fontSize: '0.875rem', fontWeight: 'bold', mb: 1 }}>
        {label}
      </Typography>
      {search}
      <Box role="group" aria-labelledby={id} sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        {all ? (
          <Chip
            label={t('select_all')}
            clickable
            aria-pressed={all.selected}
            color={all.selected ? 'primary' : 'default'}
            variant={all.selected ? 'filled' : 'outlined'}
            onClick={all.onToggle}
          />
        ) : null}
        {chips.map((chip) => (
          <Chip
            key={chip.value}
            label={chip.label}
            clickable
            aria-pressed={chip.selected}
            color={chip.selected ? 'primary' : 'default'}
            variant={chip.selected ? 'filled' : 'outlined'}
            // Two long names may differ only at the end.
            sx={{
              maxWidth: '100%',
              height: 'auto',
              minHeight: 32,
              '& .MuiChip-label': { overflowWrap: 'anywhere', whiteSpace: 'normal', py: 0.5 },
            }}
            onClick={() => onToggle(chip.value, !chip.selected)}
          />
        ))}
      </Box>
    </Box>
  );
}
