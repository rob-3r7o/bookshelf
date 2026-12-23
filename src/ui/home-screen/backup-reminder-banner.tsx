// The backup reminder on Home (plans/phase-5a.md decision 4, contract 10). No Dart equivalent: on
// the web the browser can delete a site's data. When it is due is backup-reminder-store's business.
import { Box, Button, Paper, Typography } from '@mui/material';
import { useId } from 'react';
import { Link } from 'react-router';
import { t } from '../../core/i18n/en';
import { paths } from '../app-shell/routes';
import { focusSx } from '../settings-screen/waiting-sx';

export function BackupReminderBanner({ onLater }: { onLater: () => void }) {
  const textId = useId();
  return (
    <Box
      role="region"
      aria-labelledby={textId}
      data-testid="backup-reminder"
      sx={{ maxWidth: 960, mx: 'auto', px: 1, pt: 1.5 }}
    >
      <Paper
        variant="outlined"
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 1,
          px: 2,
          py: 1.5,
        }}
      >
        <Typography id={textId} sx={{ flex: '1 1 220px', minWidth: 0, overflowWrap: 'anywhere' }}>
          {t('bookshelf_reminder_message')}
        </Typography>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, ml: 'auto' }}>
          <Button onClick={onLater} sx={focusSx}>
            {t('bookshelf_reminder_later')}
          </Button>
          <Button
            variant="contained"
            component={Link}
            to={paths.settingsBackup}
            // Outside the button: inside, the outline has the button's own colour.
            sx={[focusSx, { '&.Mui-focusVisible': { outlineOffset: 2 } }]}
          >
            {t('bookshelf_reminder_backup_now')}
          </Button>
        </Box>
      </Paper>
    </Box>
  );
}
