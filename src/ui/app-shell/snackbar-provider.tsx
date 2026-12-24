// Snackbar queue: one message at a time, the next appears after the previous one has left,
// unless a message asks to `replace` the one on screen.
import CloseIcon from '@mui/icons-material/Close';
import { Button, IconButton, Snackbar } from '@mui/material';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { t } from '../../core/i18n/en';
import { ABOVE_BOTTOM_NAV } from './navigation';
import { SnackbarContext, type Notifier, type SnackbarOptions } from './snackbar-context';

interface Entry extends SnackbarOptions {
  id: number;
  message: string;
}

const DEFAULT_DURATION_MS = 5000;

export function SnackbarProvider({ children }: { children: ReactNode }) {
  const queue = useRef<Entry[]>([]);
  const nextId = useRef(1);
  const [current, setCurrent] = useState<Entry | null>(null);
  const [open, setOpen] = useState(false);

  // True from the moment a message is taken from the queue until its exit transition ends.
  const showing = useRef(false);

  const showNext = useCallback(() => {
    const next = queue.current.shift() ?? null;
    showing.current = next !== null;
    setCurrent(next);
    setOpen(next !== null);
  }, []);

  const notify = useCallback<Notifier['notify']>(
    (message, { replace = false, ...options } = {}) => {
      const entry: Entry = { id: nextId.current++, message, ...options };
      if (replace) {
        // A new key remounts the snackbar, so the old message goes away without waiting for its
        // exit transition; what was queued before still follows.
        showing.current = true;
        setCurrent(entry);
        setOpen(true);
        return;
      }
      queue.current.push(entry);
      if (!showing.current) showNext();
    },
    [showNext],
  );
  const notifier = useMemo<Notifier>(() => ({ notify }), [notify]);

  const close = (_: unknown, reason?: string) => {
    if (reason === 'clickaway') return;
    setOpen(false);
  };

  return (
    <SnackbarContext.Provider value={notifier}>
      {children}
      <Snackbar
        key={current?.id}
        open={open}
        message={current?.message}
        autoHideDuration={current?.durationMs ?? DEFAULT_DURATION_MS}
        onClose={close}
        slotProps={{ transition: { onExited: showNext } }}
        // Above the bottom navigation bar on phones.
        sx={{ bottom: { xs: ABOVE_BOTTOM_NAV, sm: 24 } }}
        action={
          <>
            {current?.action ? (
              <Button
                color="inherit"
                size="small"
                onClick={() => {
                  if (!open) return; // a second click, while the message fades away
                  current.action?.onClick();
                  setOpen(false);
                }}
              >
                {current.action.label}
              </Button>
            ) : null}
            <IconButton
              color="inherit"
              size="small"
              aria-label={t('bookshelf_close')}
              onClick={() => setOpen(false)}
            >
              <CloseIcon fontSize="small" />
            </IconButton>
          </>
        }
      />
    </SnackbarContext.Provider>
  );
}
