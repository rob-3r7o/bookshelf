// A polite live region that is read but not seen. It stays mounted, so changes get announced.
import { Box } from '@mui/material';

export function Announcer({ message }: { message: string }) {
  return (
    <Box
      role="status"
      sx={{
        position: 'absolute',
        width: '1px',
        height: '1px',
        overflow: 'hidden',
        clip: 'rect(0 0 0 0)',
        whiteSpace: 'nowrap',
      }}
    >
      {message}
    </Box>
  );
}
