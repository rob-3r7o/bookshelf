// A polite live region that is read but not seen. It stays mounted, so changes get announced.
import { Box } from '@mui/material';
import { useEffect, useRef, useState } from 'react';

export function Announcer({ message }: { message: string }) {
  const region = useRef<HTMLDivElement>(null);
  const [text, setText] = useState(message);
  useEffect(() => {
    // A dialog hides the page from screen readers until it has faded out, and what changes
    // meanwhile is never read: a short job is done before that.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const say = () => {
      if (region.current?.closest('[aria-hidden="true"]')) timer = setTimeout(say, 50);
      else setText(message);
    };
    say();
    return () => clearTimeout(timer);
  }, [message]);
  return (
    <Box
      ref={region}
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
      {text}
    </Box>
  );
}
