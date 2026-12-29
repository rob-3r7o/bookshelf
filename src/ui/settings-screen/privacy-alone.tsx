// The privacy page without the app around it, for when the library cannot be opened
// (database-gate.tsx).
import { Typography } from '@mui/material';
import { t } from '../../core/i18n/en';
import { PrivacyText } from './privacy-text';

export default function PrivacyAlone() {
  return (
    <main>
      <Typography variant="h5" component="h1" sx={{ px: 2, pt: 2 }}>
        {t('bookshelf_privacy')}
      </Typography>
      <PrivacyText />
    </main>
  );
}
