// Stand-in for screens that arrive in later tasks or phases.
import { Box, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import type { StringKey } from '../../core/i18n/en';
import { t } from '../../core/i18n/en';
import { ScreenAppBar } from './screen-app-bar';

export function PlaceholderScreen({
  title,
  message = 'bookshelf_screen_pending',
  back,
  testId,
  children,
}: {
  title: string;
  message?: StringKey;
  back?: 'always' | 'phone';
  testId?: string;
  children?: ReactNode;
}) {
  return (
    <>
      <ScreenAppBar title={title} back={back} />
      <Box data-testid={testId} sx={{ p: 3 }}>
        <Typography>{t(message)}</Typography>
        {children}
      </Box>
    </>
  );
}
