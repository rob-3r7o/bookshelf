// The home app bar while books are selected (Dart: "X  Selected N"): a clear button and
// "N selected (M not visible)"; from 600 px, and in a low window, the bulk-edit buttons sit at the
// right (on phones they are a speed dial, see multi-select-fab/).
import CloseIcon from '@mui/icons-material/Close';
import { AppBar, Box, IconButton, Toolbar, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { t } from '../../core/i18n/en';
import { barTitleSx } from '../app-shell/bar-title-sx';

export function SelectionAppBar({
  count,
  hidden,
  onClear,
  actions,
}: {
  count: number;
  /** Selected books the current list and filters do not show. */
  hidden: number;
  onClear: () => void;
  /** Bulk-edit buttons (wide or low screens). */
  actions?: ReactNode;
}) {
  return (
    <AppBar position="sticky" sx={{ bgcolor: 'secondary.light', color: 'text.primary' }}>
      <Toolbar>
        <IconButton
          edge="start"
          aria-label={t('bookshelf_clear_selection')}
          onClick={onClear}
          sx={{ mr: 1 }}
        >
          <CloseIcon />
        </IconButton>
        <Typography
          variant="h6"
          component="h1"
          role="status"
          data-testid="selection-count"
          sx={[barTitleSx, { minWidth: 0 }]}
        >
          {t('bookshelf_selected_count', [count])}
          {hidden > 0 ? ` ${t('bookshelf_selected_hidden', [hidden])}` : ''}
        </Typography>
        <Box sx={{ flex: 1 }} />
        {actions}
      </Toolbar>
    </AppBar>
  );
}
