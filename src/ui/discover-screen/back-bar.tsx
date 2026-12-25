// The bar of a page whose title stands further down, beside its cover: only the way back, as on the
// library's own page of a book. No Dart counterpart.
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { AppBar, IconButton, Toolbar } from '@mui/material';
import { t } from '../../core/i18n/en';
import { useGoBack } from '../app-shell/use-go-back';
import { mirrorInRtl } from '../common/rtl';

export function BackBar({ fallback }: { fallback: string }) {
  const goBack = useGoBack(fallback);
  return (
    <AppBar position="sticky" sx={{ bgcolor: 'background.default', color: 'text.primary' }}>
      <Toolbar>
        <IconButton edge="start" aria-label={t('bookshelf_back')} onClick={goBack}>
          <ArrowBackIcon sx={mirrorInRtl} />
        </IconButton>
      </Toolbar>
    </AppBar>
  );
}
