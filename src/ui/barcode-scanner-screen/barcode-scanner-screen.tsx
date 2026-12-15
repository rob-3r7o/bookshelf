// Port of openreads/lib/ui/barcode_scanner_screen/barcode_scanner_screen.dart.
// Reads the rear camera, decodes EAN-13 at ~8 frames/s and stops at the first ISBN-13.
import { Alert, Box, Button, IconButton, Stack, TextField, Typography } from '@mui/material';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { devToolsEnabled } from '../../core/helpers/dev-tools';
import {
  classifyCameraError,
  openRearCamera,
  setTorch,
  supportsTorch,
  type CameraProblem,
} from './camera';
import { createDecoder } from './create-decoder';
import { releaseFrame, type BarcodeDecoder } from './decoder';
import { FrameGrabber, waitForFirstFrame } from './frame-capture';
import { acceptScannedCode } from './isbn';
import { registerStream, stopStream } from './track-registry';

const FRAME_INTERVAL_MS = 125; // at most ~8 frames per second
// Stop with an error instead of retrying forever when capture or decoding keeps failing.
const MAX_CONSECUTIVE_FAILURES = 10;

type Problem = CameraProblem | 'decoder-failed' | 'capture-failed';

const PROBLEM_TEXT: Record<Problem, string> = {
  'permission-denied':
    'Camera permission was denied. Allow camera access for this site in your browser settings, or type the ISBN below.',
  'no-camera': 'No usable camera was found on this device. Type the ISBN below instead.',
  unsupported: 'Camera access is not available here (it needs HTTPS). Type the ISBN below instead.',
  failed: 'The camera could not be started. Type the ISBN below instead.',
  'decoder-failed':
    'The barcode reader could not be loaded. Check your connection and reload, or type the ISBN below.',
  'capture-failed':
    'The camera picture could not be read by the barcode reader on this device. Type the ISBN below instead.',
};

export interface BarcodeScannerScreenProps {
  onScanned: (isbn: string) => void;
  onClose?: () => void;
  /** Use zxing-wasm even if the browser has BarcodeDetector. */
  forceFallback?: boolean;
}

export function BarcodeScannerScreen({
  onScanned,
  onClose,
  forceFallback = false,
}: BarcodeScannerScreenProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const onScannedRef = useRef(onScanned);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);
  const [decoderKind, setDecoderKind] = useState<string | null>(null);
  const [manual, setManual] = useState('');
  const [manualError, setManualError] = useState(false);
  const stopRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    onScannedRef.current = onScanned;
  }, [onScanned]);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Loaded in parallel with the camera: the wasm download overlaps the permission prompt.
    // Aborted by stop(): cancels decoder loading and the wait for the first frame.
    const lifecycle = new AbortController();
    const decoderPromise = createDecoder({ forceFallback, signal: lifecycle.signal });
    decoderPromise.catch(() => undefined);

    const stop = () => {
      stopped = true;
      clearTimeout(timer);
      if (stream) stopStream(stream);
      // Terminates the worker even if it is still loading (or never answers).
      lifecycle.abort();
      void decoderPromise.then(
        (d) => d.dispose(),
        () => undefined,
      );
      if (videoRef.current) videoRef.current.srcObject = null;
      trackRef.current = null;
    };
    stopRef.current = stop;

    const fail = (p: Problem) => {
      if (stopped) return;
      stop();
      setProblem(p);
    };

    const run = async () => {
      try {
        stream = await openRearCamera();
      } catch (e) {
        fail(classifyCameraError(e));
        return;
      }
      if (stopped) {
        stopStream(stream);
        return;
      }
      registerStream(stream);
      const track = stream.getVideoTracks()[0];
      trackRef.current = track ?? null;
      if (track && supportsTorch(track)) setTorchAvailable(true);

      const video = videoRef.current;
      if (!video) return fail('failed');
      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        return fail('failed');
      }
      let activeDecoder: BarcodeDecoder;
      try {
        activeDecoder = await decoderPromise;
      } catch {
        return fail('decoder-failed');
      }
      if (stopped) return;
      setDecoderKind(activeDecoder.kind);

      const grabber = FrameGrabber.create({ acceptsBitmaps: activeDecoder.acceptsBitmaps });
      if (!grabber) return fail('capture-failed');

      // Scan timer: from the first frame of the camera preview to the accepted result.
      if (!(await waitForFirstFrame(video, lifecycle.signal))) return;
      const startedAt = performance.now();
      let failures = 0;

      const tick = async () => {
        if (stopped) return;
        const tickStart = performance.now();
        let isbn: string | null = null;
        try {
          if (video.videoWidth > 0) {
            const frame = await grabber.grab(video);
            if (stopped) {
              releaseFrame(frame);
              return;
            }
            const codes = await activeDecoder.decode(frame);
            isbn = codes.map(acceptScannedCode).find((c) => c !== null) ?? null;
            failures = 0;
          }
        } catch {
          // A single bad frame is not fatal, but not being able to read frames at all is.
          if (!stopped && ++failures >= MAX_CONSECUTIVE_FAILURES) return fail('capture-failed');
        }
        if (stopped) return;
        if (isbn !== null) {
          setElapsedMs(Math.round(performance.now() - startedAt));
          stop();
          onScannedRef.current(isbn);
          return;
        }
        const wait = Math.max(0, FRAME_INTERVAL_MS - (performance.now() - tickStart));
        timer = setTimeout(() => void tick(), wait);
      };
      void tick();
    };

    void run();
    return stop;
  }, [forceFallback]);

  const toggleTorch = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const next = !torchOn;
    setTorch(track, next).then(
      () => setTorchOn(next),
      () => setTorchAvailable(false),
    );
  }, [torchOn]);

  const submitManual = (event: FormEvent) => {
    event.preventDefault();
    const isbn = acceptScannedCode(manual.replace(/[\s-]/g, ''));
    if (isbn === null) {
      setManualError(true);
      return;
    }
    stopRef.current();
    onScanned(isbn);
  };

  return (
    <Stack sx={{ bgcolor: 'black', color: 'white', minHeight: '100dvh' }} spacing={2}>
      <Stack direction="row" sx={{ p: 1, alignItems: 'center', justifyContent: 'space-between' }}>
        <Typography variant="h6">Scan ISBN</Typography>
        <Stack direction="row" spacing={1}>
          {torchAvailable && (
            <Button color="inherit" onClick={toggleTorch} aria-pressed={torchOn}>
              {torchOn ? 'Torch off' : 'Torch on'}
            </Button>
          )}
          {onClose && (
            <IconButton
              color="inherit"
              onClick={() => {
                stopRef.current();
                onClose();
              }}
              aria-label="Close scanner"
            >
              ✕
            </IconButton>
          )}
        </Stack>
      </Stack>

      {problem ? (
        <Alert severity="error" data-testid="scanner-problem" data-problem={problem}>
          {PROBLEM_TEXT[problem]}
        </Alert>
      ) : (
        <Box
          component="video"
          ref={videoRef}
          muted
          playsInline
          data-testid="scanner-video"
          sx={{ width: '100%', maxHeight: '60dvh', objectFit: 'cover', bgcolor: '#111' }}
        />
      )}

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

      <Box component="form" onSubmit={submitManual} sx={{ p: 2, bgcolor: 'background.paper' }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
          <TextField
            label="Type the ISBN instead"
            size="small"
            fullWidth
            value={manual}
            onChange={(e) => {
              setManual(e.target.value);
              setManualError(false);
            }}
            error={manualError}
            helperText={manualError ? 'Enter a valid 13-digit ISBN starting with 978 or 979' : ' '}
            slotProps={{ htmlInput: { inputMode: 'numeric', 'data-testid': 'manual-isbn' } }}
          />
          <Button type="submit" variant="contained">
            Use
          </Button>
        </Stack>
      </Box>
    </Stack>
  );
}
