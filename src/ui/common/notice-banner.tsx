// A message with its buttons at the top of a page, in the flow: it covers nothing. No Dart
// counterpart.
import { Box, Paper, Typography } from '@mui/material';
import { useId, type ReactNode } from 'react';

export function NoticeBanner({
  text,
  detail,
  testId,
  children,
}: {
  text: string;
  detail?: string | null;
  testId: string;
  /** The buttons. */
  children: ReactNode;
}) {
  const textId = useId();
  return (
    <Box
      role="region"
      aria-labelledby={textId}
      data-testid={testId}
      sx={{ maxWidth: 960, mx: 'auto', px: 1, pt: 1.5 }}
    >
      <Paper
        variant="outlined"
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 1,
          px: 2,
          py: 1.5,
        }}
      >
        <Box sx={{ flex: '1 1 220px', minWidth: 0, overflowWrap: 'anywhere' }}>
          <Typography id={textId}>{text}</Typography>
          {detail ? (
            <Typography sx={{ fontSize: '0.875rem' }} color="text.secondary">
              {detail}
            </Typography>
          ) : null}
        </Box>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, ml: 'auto' }}>{children}</Box>
      </Paper>
    </Box>
  );
}
