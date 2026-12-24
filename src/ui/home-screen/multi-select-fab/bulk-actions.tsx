// The bulk actions as controls: toolbar buttons in the selection app bar from 600 px, a
// speed dial in place of the add button on phones (lib/ui/home_screen/widgets/multi_select_fab.dart).
import BusinessIcon from '@mui/icons-material/Business';
import CollectionsBookmarkIcon from '@mui/icons-material/CollectionsBookmark';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import PersonIcon from '@mui/icons-material/Person';
import { IconButton, SpeedDial, SpeedDialAction, SpeedDialIcon, Tooltip } from '@mui/material';
import { useState, type ReactNode } from 'react';
import { t } from '../../../core/i18n/en';
import { ABOVE_BOTTOM_NAV } from '../../app-shell/navigation';
import type { BulkAction } from './use-bulk-edit';

const ACTIONS: { action: BulkAction; label: () => string; icon: ReactNode }[] = [
  { action: 'format', label: () => t('change_book_format'), icon: <MenuBookIcon /> },
  { action: 'publisher', label: () => t('change_books_publisher'), icon: <BusinessIcon /> },
  { action: 'author', label: () => t('change_books_author'), icon: <PersonIcon /> },
  {
    action: 'series',
    label: () => t('bookshelf_series_change'),
    icon: <CollectionsBookmarkIcon />,
  },
  { action: 'delete', label: () => t('delete_books'), icon: <DeleteIcon /> },
];

export function BulkToolbarButtons({ onAction }: { onAction: (action: BulkAction) => void }) {
  return (
    <>
      {ACTIONS.map(({ action, label, icon }) => (
        <Tooltip key={action} title={label()}>
          <IconButton
            aria-label={label()}
            data-testid={`bulk-${action}`}
            onClick={() => onAction(action)}
          >
            {icon}
          </IconButton>
        </Tooltip>
      ))}
    </>
  );
}

export function BulkSpeedDial({ onAction }: { onAction: (action: BulkAction) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <SpeedDial
      open={open}
      // Only a click or key press (reason 'toggle') opens the dial. Hovering or focusing the button
      // just before the click would open it, and the click that follows would then close it again
      // (Firefox focuses on mouse down).
      onOpen={(_event, reason) => {
        if (reason === 'toggle') setOpen(true);
      }}
      onClose={(_event, reason) => {
        if (reason !== 'mouseLeave') setOpen(false);
      }}
      ariaLabel={t('selected')}
      data-testid="bulk-speed-dial"
      icon={<SpeedDialIcon icon={<EditIcon />} />}
      sx={{
        position: 'fixed',
        right: 16,
        bottom: ABOVE_BOTTOM_NAV,
        // Closer together in a low window (two apps on one screen): the last one has to fit too.
        '@media (max-height: 460px)': { '& .MuiSpeedDialAction-fab': { my: 0.25 } },
      }}
    >
      {ACTIONS.map(({ action, label, icon }) => (
        <SpeedDialAction
          key={action}
          icon={icon}
          slotProps={{
            tooltip: { title: label(), open: true },
            // As wide as the words: each label stays beside its own button.
            staticTooltipLabel: { sx: { width: 'max-content', maxWidth: 'calc(100vw - 96px)' } },
          }}
          aria-label={label()}
          data-testid={`bulk-${action}`}
          // Pressing the mouse on a label would take the focus from the dial, which closes it before
          // the button is let go: the click would then land on the page below.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setOpen(false);
            onAction(action);
          }}
        />
      ))}
    </SpeedDial>
  );
}
