// Placeholder; the port of this part comes later: lib/ui/settings_screen/settings_accent_screen.dart
import { t } from '../../core/i18n/en';
import { PlaceholderScreen } from '../app-shell/placeholder-screen';
import { paths } from '../app-shell/routes';

export function SettingsAccentScreen() {
  return (
    <PlaceholderScreen
      title={t('select_accent_color')}
      back="always"
      backFallback={paths.settings}
      testId="route-settings-accent"
    />
  );
}
