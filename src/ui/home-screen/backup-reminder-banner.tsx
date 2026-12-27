// The backup reminder on Home (plans/phase-5a.md decision 4, contract 10). No Dart equivalent: on
// the web the browser can delete a site's data. When it is due is backup-reminder-store's business.
import { Button } from '@mui/material';
import { Link } from 'react-router';
import { t } from '../../core/i18n/en';
import { paths } from '../app-shell/routes';
import { NoticeBanner } from '../common/notice-banner';
import { focusSx } from '../settings-screen/waiting-sx';

export function BackupReminderBanner({ onLater }: { onLater: () => void }) {
  return (
    <NoticeBanner text={t('bookshelf_reminder_message')} testId="backup-reminder">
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
    </NoticeBanner>
  );
}
