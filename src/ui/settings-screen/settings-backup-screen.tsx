// Placeholder; the port of this part comes later: lib/ui/settings_screen/settings_backup_screen.dart
import { t } from '../../core/i18n/en';
import { PlaceholderScreen } from '../app-shell/placeholder-screen';
import { paths } from '../app-shell/routes';

export function SettingsBackupScreen() {
  return (
    <PlaceholderScreen
      title={t('backup')}
      back="always"
      backFallback={paths.settings}
      testId="route-settings-backup"
    />
  );
}
