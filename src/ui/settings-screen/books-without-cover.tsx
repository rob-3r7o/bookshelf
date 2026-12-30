// Books come from the other devices without their covers. No Dart equivalent.
import { Link, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router';
import { t } from '../../core/i18n/en';
import { ts } from '../../core/i18n/sync';
import { useLibrary } from '../app-shell/app-stores';
import { paths } from '../app-shell/routes';

export function BooksWithoutCover({ canSync }: { canSync: boolean }) {
  const count = useLibrary((s) => s.books.filter((b) => !b.deleted && !b.hasCover).length);
  if (count === 0) return null;
  return (
    <Typography data-testid="sync-no-covers" sx={{ mt: 2 }}>
      {ts(canSync ? 'bookshelf_sync_no_covers' : 'bookshelf_coversync_missing', [count])}{' '}
      <Link component={RouterLink} to={paths.settingsMissingCovers}>
        {t('download_missing_covers')}
      </Link>
    </Typography>
  );
}
