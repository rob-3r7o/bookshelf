// The home app bar while books are selected (Dart: "X  Selected N"): a clear button and
// "N selected (M not visible)". The bulk-edit actions join it in the bulk-edit task.
import CloseIcon from '@mui/icons-material/Close';
import { AppBar, IconButton, Toolbar, Typography } from '@mui/material';
import { t } from '../../core/i18n/en';

export function SelectionAppBar({
  count,
  hidden,
  onClear,
}: {
  count: number;
  /** Selected books the current list and filters do not show. */
  hidden: number;
  onClear: () => void;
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
        <Typography variant="h6" component="h1" noWrap role="status" data-testid="selection-count">
          {t('bookshelf_selected_count', [count])}
          {hidden > 0 ? ` ${t('bookshelf_selected_hidden', [hidden])}` : ''}
        </Typography>
      </Toolbar>
    </AppBar>
  );
}
