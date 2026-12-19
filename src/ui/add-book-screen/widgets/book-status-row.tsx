// Port of lib/ui/add_book_screen/widgets/book_status_row.dart and
// lib/ui/add_book_screen/widgets/animated_status_button.dart: the four status buttons. Here they
// are one radio group (arrow keys move the choice, Tab enters and leaves it) in a four-column grid
// that fits a 360 px screen: an icon above a label that wraps instead of being clipped. Dart
// widened the selected button with an animation; the selected one is filled instead (the layout
// stays still).
import AutorenewIcon from '@mui/icons-material/Autorenew';
import DoneIcon from '@mui/icons-material/Done';
import NotInterestedIcon from '@mui/icons-material/NotInterested';
import TimelapseIcon from '@mui/icons-material/Timelapse';
import { Box } from '@mui/material';
import type { ReactElement } from 'react';
import { BookStatus } from '../../../core/constants/enums/book-status';
import { t, type StringKey } from '../../../core/i18n/en';
import { ab } from '../strings';

const OPTIONS: readonly { status: BookStatus; icon: ReactElement; label: StringKey }[] = [
  { status: BookStatus.read, icon: <DoneIcon />, label: 'book_status_finished' },
  { status: BookStatus.inProgress, icon: <AutorenewIcon />, label: 'book_status_in_progress' },
  { status: BookStatus.forLater, icon: <TimelapseIcon />, label: 'book_status_for_later' },
  { status: BookStatus.unfinished, icon: <NotInterestedIcon />, label: 'book_status_unfinished' },
];

export function BookStatusRow({
  status,
  onChange,
  readOnly = false,
}: {
  status: BookStatus;
  onChange: (status: BookStatus) => void;
  readOnly?: boolean;
}) {
  return (
    <Box
      role="radiogroup"
      aria-label={ab('bookshelf_status_label')}
      data-testid="status-row"
      sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 1 }}
    >
      {OPTIONS.map((option) => {
        const selected = option.status === status;
        return (
          <Box
            key={option.status}
            component="label"
            data-testid={`status-${option.status}`}
            sx={{
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 0.25,
              minHeight: 60,
              px: 0.5,
              py: 1,
              borderRadius: 3,
              cursor: readOnly ? 'default' : 'pointer',
              textAlign: 'center',
              bgcolor: selected ? 'primary.main' : 'action.hover',
              color: selected ? 'primary.contrastText' : 'text.primary',
              '&:has(input:focus-visible)': {
                outline: '2px solid',
                outlineOffset: 2,
                outlineColor: 'primary.main',
              },
              '&:hover': { filter: readOnly ? 'none' : 'brightness(0.95)' },
            }}
          >
            <Box
              component="input"
              type="radio"
              name="book-status"
              checked={selected}
              disabled={false}
              onChange={() => !readOnly && onChange(option.status)}
              sx={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                m: 0,
                opacity: 0,
                cursor: 'inherit',
              }}
            />
            {option.icon}
            <Box
              component="span"
              sx={{ fontSize: '0.8125rem', lineHeight: 1.2, overflowWrap: 'anywhere' }}
            >
              {t(option.label)}
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}
