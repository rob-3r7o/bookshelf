// Placeholder; the port of this part comes later: lib/ui/settings_screen/download_missing_covers_screen.dart
import { t } from '../../core/i18n/en';
import { PlaceholderScreen } from '../app-shell/placeholder-screen';
import { paths } from '../app-shell/routes';

export function DownloadMissingCoversScreen() {
  return (
    <PlaceholderScreen
      title={t('download_missing_covers')}
      back="always"
      backFallback={paths.settings}
      testId="route-settings-missing-covers"
    />
  );
}
