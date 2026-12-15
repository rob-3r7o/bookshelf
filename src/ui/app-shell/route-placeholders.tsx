// Stand-in screens for routes whose real screens arrive in later tasks.
import { Box, Button, Typography } from '@mui/material';
import { Link, useParams } from 'react-router';
import { t } from '../../core/i18n/en';
import { PlaceholderScreen } from './placeholder-screen';
import { ScreenAppBar } from './screen-app-bar';
import { paths, type SimilarKind } from './routes';

export function BookPlaceholder({
  titleKey,
}: {
  titleKey?: 'edit_book' | 'add_new_book' | 'duplicate_book';
}) {
  const { id } = useParams();
  return (
    <PlaceholderScreen
      title={titleKey ? t(titleKey) : t('bookshelf_app_name')}
      back="always"
      testId="route-book"
    >
      {id !== undefined ? <Typography data-testid="route-param">{id}</Typography> : null}
    </PlaceholderScreen>
  );
}

export function SimilarPlaceholder({ kind }: { kind: SimilarKind }) {
  // React Router has already decoded the segment: this is the original tag/author/publisher text.
  const { value } = useParams();
  return (
    <PlaceholderScreen
      title={t('bookshelf_app_name')}
      back="always"
      testId={`route-similar-${kind}`}
    >
      <Typography data-testid="route-param">{value}</Typography>
    </PlaceholderScreen>
  );
}

export function NotFoundScreen() {
  return (
    <>
      <ScreenAppBar title={t('bookshelf_app_name')} />
      <Box sx={{ p: 3 }} data-testid="route-not-found">
        <Typography sx={{ mb: 2 }}>{t('bookshelf_page_not_found')}</Typography>
        <Button component={Link} to={paths.home} variant="contained">
          {t('bookshelf_go_home')}
        </Button>
      </Box>
    </>
  );
}
