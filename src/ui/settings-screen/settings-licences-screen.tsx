// Placeholder for the third-party licences page (Dart used Flutter's built-in showLicensePage).
import { t } from '../../core/i18n/en';
import { PlaceholderScreen } from '../app-shell/placeholder-screen';
import { paths } from '../app-shell/routes';

export function SettingsLicencesScreen() {
  return (
    <PlaceholderScreen
      title={t('bookshelf_third_party_licences')}
      back="always"
      backFallback={paths.settings}
      testId="route-settings-licences"
    />
  );
}
