// Port of openreads/lib/ui/barcode_scanner_screen/barcode_scanner_screen.dart as a full-screen
// dialog (plans/phase-3.md contract 9). It has no URL: the page underneath (a form draft, search
// results) stays mounted. Reads the rear camera, decodes the central 80 % of each frame at ~8
// frames/s and delivers the first ISBN-13, or one typed by hand. It needs a data router: browser
// Back closes it (see use-dialog-history.ts).
import CloseIcon from '@mui/icons-material/Close';
import {
  AppBar,
  Alert,
  Box,
  Button,
  Dialog,
  IconButton,
  Stack,
  TextField,
  Toolbar,
  Typography,
} from '@mui/material';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { devToolsEnabled } from '../../core/helpers/dev-tools';
import { t } from '../../core/i18n/en';
import { CameraSession, type ScannerProblem, type SessionState } from './camera-session';
import { acceptScannedCode } from './isbn';
import { useDialogHistory } from './use-dialog-history';

/** Without a read for this long the dialog suggests the torch or typing the ISBN. */
export const HINT_AFTER_MS = 20_000;

const PROBLEM_TEXT: Record<ScannerProblem, Parameters<typeof t>[0]> = {
  'permission-denied': 'bookshelf_scanner_permission_denied',
  'no-camera': 'bookshelf_scanner_no_camera',
  unsupported: 'bookshelf_scanner_unsupported',
  failed: 'bookshelf_scanner_failed',
  'decoder-failed': 'bookshelf_scanner_decoder_failed',
  'capture-failed': 'bookshelf_scanner_capture_failed',
};

// The preview may use at most this share of the viewport height, so the form stays in reach.
const PREVIEW_MAX_VH = 55;
const PREVIEW_MAX_WIDTH_PX = 640;

export interface ScannerDialogProps {
  open: boolean;
  /** Called at most once per opening, with an ISBN-13 (scanned or typed). */
  onScanned: (isbn: string) => void;
  /** Close button, Esc or browser Back. The owner sets `open` to false. */
  onClose: () => void;
  /**
   * Where focus goes on close when the element that opened the dialog is gone (a menu item whose
   * menu has closed, say): the add button, the screen heading. Called when the dialog has closed.
   */
  returnFocusTo?: () => HTMLElement | null;
  /** Use zxing-wasm even if the browser has BarcodeDetector. */
  forceFallback?: boolean;
}

export function ScannerDialog({
  open,
  onScanned,
  onClose,
  returnFocusTo,
  forceFallback = false,
}: ScannerDialogProps) {
  const titleId = useId();
  useDialogHistory(open, onClose);

  // The element focused when the dialog opened. Read in a layout effect: it runs before the
  // dialog's focus trap moves focus inside.
  const trigger = useRef<HTMLElement | null>(null);
  // True from opening until focus has been given back.
  const focusOwed = useRef(false);
  useLayoutEffect(() => {
    if (!open) return;
    trigger.current = document.activeElement as HTMLElement | null;
    focusOwed.current = true;
  }, [open]);
  const returnFocusRef = useRef(returnFocusTo);
  useEffect(() => {
    returnFocusRef.current = returnFocusTo;
  });
  const restoreFocus = useCallback(() => {
    const opener = trigger.current;
    trigger.current = null;
    focusOwed.current = false;
    // `body` has focus when the opener was removed from the page in the same render.
    const usable = opener && opener !== document.body && opener.isConnected;
    const target = usable ? opener : (returnFocusRef.current?.() ?? null);
    target?.focus();
  }, []);

  // Unmounted while open or closing: there is no exit transition, so focus is given back here.
  // After the commit (a microtask), where React's simulated unmount in StrictMode, which mounts
  // again at once, can be told from a real one.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      queueMicrotask(() => {
        if (!mounted.current && focusOwed.current) restoreFocus();
      });
    };
  }, [restoreFocus]);

  return (
    <Dialog
      fullScreen
      open={open}
      onClose={() => onClose()}
      aria-labelledby={titleId}
      // Done by hand in restoreFocus, which also covers an opener that no longer exists.
      disableRestoreFocus
      slotProps={{
        transition: { onExited: restoreFocus },
        paper: { sx: { bgcolor: '#000', color: '#fff' } },
      }}
    >
      <ScannerBody
        open={open}
        titleId={titleId}
        onScanned={onScanned}
        onClose={onClose}
        forceFallback={forceFallback}
      />
    </Dialog>
  );
}

interface BodyProps {
  open: boolean;
  titleId: string;
  onScanned: (isbn: string) => void;
  onClose: () => void;
  forceFallback: boolean;
}

const insetX = {
  // The notch stays on its side of the device in a right-to-left language.
  '/* @noflip */ padding-left': 'env(safe-area-inset-left)',
  '/* @noflip */ padding-right': 'env(safe-area-inset-right)',
};

function ScannerBody({ open, titleId, onScanned, onClose, forceFallback }: BodyProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const sessionRef = useRef<CameraSession | null>(null);
  const onScannedRef = useRef(onScanned);
  useEffect(() => {
    onScannedRef.current = onScanned;
  });

  const [state, setState] = useState<SessionState>('starting');
  const [problem, setProblem] = useState<ScannerProblem | null>(null);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [hint, setHint] = useState(false);
  const [ratio, setRatio] = useState(4 / 3);
  const [mirrored, setMirrored] = useState(false);
  const [decoderKind, setDecoderKind] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);
  const [manual, setManual] = useState('');
  const [manualError, setManualError] = useState(false);

  // One session per opening: the camera, the decoder and the page listeners live and die with it.
  useEffect(() => {
    if (!open) return;
    const session = new CameraSession({
      getVideo: () => videoRef.current,
      forceFallback,
      onCode: (isbn, info) => {
        setResult(isbn);
        setElapsedMs(info.elapsedMs);
        onScannedRef.current(isbn);
      },
      onState: (next) => {
        setState(next);
        if (next === 'starting') {
          // A new opening (or a try again) starts clean.
          setProblem(null);
          setResult(null);
          setElapsedMs(null);
        }
      },
      onProblem: setProblem,
      onTorchAvailable: (available) => {
        setTorchAvailable(available);
        if (!available) setTorchOn(false);
      },
      onDecoderKind: setDecoderKind,
    });
    sessionRef.current = session;
    session.start();
    return () => {
      session.dispose();
      if (sessionRef.current === session) sessionRef.current = null;
    };
  }, [open, forceFallback]);

  // The hint clock runs while frames are being read; hiding the page and coming back restarts it.
  useEffect(() => {
    if (state !== 'scanning') return;
    const timer = setTimeout(() => setHint(true), HINT_AFTER_MS);
    return () => {
      clearTimeout(timer);
      setHint(false);
    };
  }, [state]);

  // The preview keeps the camera's own proportions (the viewfinder is a fixed share of it), so a
  // rotation of the phone, which swaps the video's width and height, has to be followed.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const update = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        setRatio(video.videoWidth / video.videoHeight);
      }
    };
    video.addEventListener('loadedmetadata', update);
    video.addEventListener('resize', update);
    return () => {
      video.removeEventListener('loadedmetadata', update);
      video.removeEventListener('resize', update);
    };
  }, []);

  // No camera: the typed ISBN is the way forward, so it gets the focus.
  useEffect(() => {
    if (problem) inputRef.current?.focus();
  }, [problem]);

  const toggleTorch = () => {
    const next = !torchOn;
    void sessionRef.current?.toggleTorch(next).then((ok) => {
      if (ok) setTorchOn(next);
    });
  };

  const submitManual = (event: FormEvent) => {
    event.preventDefault();
    const isbn = acceptScannedCode(manual.replace(/[\s-]/g, ''));
    if (isbn === null) {
      setManualError(true);
      return;
    }
    sessionRef.current?.submit(isbn);
  };

  const scanning = state === 'starting' || state === 'scanning';
  const status = result
    ? t('bookshelf_scanner_scanned', [result])
    : scanning && !problem
      ? t('bookshelf_scanner_scanning')
      : '';

  const form = (
    <Box
      component="form"
      onSubmit={submitManual}
      noValidate
      sx={{ p: 2, bgcolor: 'background.paper', color: 'text.primary' }}
    >
      <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
        <TextField
          label={t('bookshelf_scanner_manual_label')}
          size="small"
          fullWidth
          value={manual}
          inputRef={inputRef}
          onChange={(e) => {
            setManual(e.target.value);
            setManualError(false);
          }}
          error={manualError}
          helperText={manualError ? t('bookshelf_scanner_invalid_isbn') : ' '}
          slotProps={{
            htmlInput: { inputMode: 'numeric', dir: 'ltr', 'data-testid': 'manual-isbn' },
          }}
        />
        <Button type="submit" variant="contained">
          {t('bookshelf_scanner_use')}
        </Button>
      </Stack>
    </Box>
  );

  return (
    <>
      <AppBar
        position="static"
        color="transparent"
        elevation={0}
        sx={{ pt: 'env(safe-area-inset-top)', color: 'inherit' }}
      >
        <Toolbar
          sx={{
            '/* @noflip */ padding-left': 'max(16px, env(safe-area-inset-left))',
            '/* @noflip */ padding-right': 'max(16px, env(safe-area-inset-right))',
          }}
        >
          <Typography id={titleId} variant="h6" component="h1" sx={{ flex: 1 }}>
            {t('add_scan')}
          </Typography>
          {torchAvailable && (
            // The label says what it does next, so it is no pressed button as well.
            <Button color="inherit" onClick={toggleTorch}>
              {torchOn ? t('bookshelf_scanner_torch_off') : t('bookshelf_scanner_torch_on')}
            </Button>
          )}
          <IconButton
            color="inherit"
            edge="end"
            onClick={() => onClose()}
            aria-label={t('bookshelf_scanner_close')}
          >
            <CloseIcon />
          </IconButton>
        </Toolbar>
      </AppBar>

      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          pb: 'env(safe-area-inset-bottom)',
          ...insetX,
        }}
      >
        <Stack spacing={2} sx={{ maxWidth: PREVIEW_MAX_WIDTH_PX, mx: 'auto', width: '100%' }}>
          {problem && (
            <Alert
              severity="warning"
              data-testid="scanner-problem"
              data-problem={problem}
              action={
                <Button color="inherit" size="small" onClick={() => sessionRef.current?.retry()}>
                  {t('try_again')}
                </Button>
              }
            >
              {t(PROBLEM_TEXT[problem])}
            </Alert>
          )}
          {problem && form}

          {/* Always mounted: the session needs the element, and a hidden one costs nothing. */}
          <Box
            sx={{
              position: 'relative',
              mx: 'auto',
              width: '100%',
              maxWidth: `min(${PREVIEW_MAX_WIDTH_PX}px, calc(${PREVIEW_MAX_VH}dvh * ${ratio}))`,
              aspectRatio: String(ratio),
              bgcolor: '#111',
              overflow: 'hidden',
              display: problem ? 'none' : 'block',
            }}
          >
            <Box
              component="video"
              ref={videoRef}
              muted
              playsInline
              aria-label={t('bookshelf_scanner_preview')}
              data-testid="scanner-video"
              onLoadedMetadata={() => {
                const track = (
                  videoRef.current?.srcObject as MediaStream | null
                )?.getVideoTracks()[0];
                setMirrored(track?.getSettings?.().facingMode === 'user');
              }}
              sx={{
                display: 'block',
                width: '100%',
                height: '100%',
                objectFit: 'fill',
                transform: mirrored ? 'scaleX(-1)' : 'none',
              }}
            />
            {/* The part of the picture that is read: the central 80 %. */}
            <Box
              aria-hidden
              data-testid="scanner-viewfinder"
              sx={{
                position: 'absolute',
                inset: '10%',
                border: '2px solid rgba(255,255,255,0.9)',
                borderRadius: 1,
                boxShadow: '0 0 0 100vmax rgba(0,0,0,0.45)',
                pointerEvents: 'none',
              }}
            />
          </Box>

          <Box role="status" aria-live="polite" sx={{ px: 2, minHeight: '1.5em' }}>
            <Typography data-testid="scanner-status">{status}</Typography>
            {hint && !problem && !result && (
              <Typography data-testid="scanner-hint" sx={{ mt: 1, color: 'grey.300' }}>
                {t('bookshelf_scanner_hint')}
              </Typography>
            )}
          </Box>

          {devToolsEnabled && decoderKind !== null && (
            <Typography data-testid="decoder-kind" sx={{ px: 2 }}>
              Decoder: {decoderKind}
            </Typography>
          )}
          {devToolsEnabled && elapsedMs !== null && (
            <Typography data-testid="scan-time" sx={{ px: 2 }}>
              Scan time (preview visible to result): {elapsedMs} ms
            </Typography>
          )}

          {!problem && form}
        </Stack>
      </Box>
    </>
  );
}
