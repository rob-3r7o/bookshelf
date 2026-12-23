// Stand-in for screens that arrive in later tasks or phases.
import { Box, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import type { StringKey } from '../../core/i18n/en';
import { t } from '../../core/i18n/en';
import { useLocation } from 'react-router';
import { paths } from './routes';
import { ScreenAppBar } from './screen-app-bar';
import { SettingsOverflowMenu } from './settings-overflow-menu';

export function PlaceholderScreen({
  title,
  message = 'bookshelf_screen_pending',
  back,
  backFallback,
  testId,
  children,
}: {
  title: string;
  message?: StringKey;
  back?: 'always' | 'phone';
  backFallback?: string;
  testId?: string;
  children?: ReactNode;
}) {
  // The Statistics page carries the Settings overflow on phones (its real screen, in a later
  // phase, keeps using <SettingsOverflowMenu />).
  const onStatistics = useLocation().pathname === paths.statistics;
  return (
    <>
      <ScreenAppBar
        title={title}
        back={back}
        backFallback={backFallback}
        actions={onStatistics ? <SettingsOverflowMenu /> : undefined}
      />
      <Box data-testid={testId} sx={{ p: 3 }}>
        <Typography>{t(message)}</Typography>
        {children}
      </Box>
    </>
  );
}
