// Placeholder; the port of this part comes later: lib/ui/settings_screen/settings_apperance_screen.dart
import { t } from '../../core/i18n/en';
import { PlaceholderScreen } from '../app-shell/placeholder-screen';
import { paths } from '../app-shell/routes';

export function SettingsApperanceScreen() {
  return (
    <PlaceholderScreen
      title={t('apperance')}
      back="always"
      backFallback={paths.settings}
      testId="route-settings-appearance"
    />
  );
}
