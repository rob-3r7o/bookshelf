// Placeholder; the port of this part comes later: lib/ui/settings_screen/set_default_book_tags_screen.dart
import { t } from '../../core/i18n/en';
import { PlaceholderScreen } from '../app-shell/placeholder-screen';
import { paths } from '../app-shell/routes';

export function SetDefaultBookTagsScreen() {
  return (
    <PlaceholderScreen
      title={t('set_default_tags')}
      back="always"
      backFallback={paths.settings}
      testId="route-settings-default-tags"
    />
  );
}
