// The privacy page: reachable without an account, and at an address of its own (Google asks for it).
import { Box } from '@mui/material';
import { t } from '../../core/i18n/en';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { PrivacyText } from './privacy-text';

export function SettingsPrivacyScreen() {
  return (
    <>
      <ScreenAppBar title={t('bookshelf_privacy')} back="always" backFallback={paths.settings} />
      <Box data-testid="route-settings-privacy">
        <PrivacyText />
      </Box>
    </>
  );
}
