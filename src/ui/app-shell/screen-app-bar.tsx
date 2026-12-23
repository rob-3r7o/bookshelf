// Top app bar shared by the shell's screens: optional back button, title, trailing actions.
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { AppBar, IconButton, Toolbar, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { t } from '../../core/i18n/en';
import { mirrorInRtl } from '../common/rtl';
import { barTitleSx } from './bar-title-sx';
import { useGoBack } from './use-go-back';
import { useLayout } from './use-layout';

export function ScreenAppBar({
  title,
  back,
  backFallback,
  actions,
}: {
  /** Text, or content with its own markup (similar books: label + value). */
  title: ReactNode;
  /** `phone`: only on phones (wide screens reach the section from the navigation rail). */
  back?: 'always' | 'phone';
  /** Where Back goes when the page was opened directly (default: home). */
  backFallback?: string;
  actions?: ReactNode;
}) {
  const goBack = useGoBack(backFallback);
  const layout = useLayout();
  const showBack = back === 'always' || (back === 'phone' && layout === 'phone');
  return (
    <AppBar position="sticky" sx={{ bgcolor: 'background.default', color: 'text.primary' }}>
      <Toolbar>
        {showBack ? (
          <IconButton edge="start" aria-label={t('bookshelf_back')} onClick={goBack} sx={{ mr: 1 }}>
            <ArrowBackIcon sx={mirrorInRtl} />
          </IconButton>
        ) : null}
        <Typography variant="h6" component="h1" sx={[{ flex: 1, minWidth: 0 }, barTitleSx]}>
          {title}
        </Typography>
        {actions}
      </Toolbar>
    </AppBar>
  );
}
