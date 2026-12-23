// Placeholder; the port of this part comes later: lib/ui/settings_screen/set_book_lists_order_screen.dart
import { t } from '../../core/i18n/en';
import { PlaceholderScreen } from '../app-shell/placeholder-screen';
import { paths } from '../app-shell/routes';

export function SetBookListsOrderScreen() {
  return (
    <PlaceholderScreen
      title={t('tabs_order')}
      back="always"
      backFallback={paths.settings}
      testId="route-settings-lists-order"
    />
  );
}
