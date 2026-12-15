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
import { type BarcodeDecoder } from './decoder';
import { acceptScannedCode } from './isbn';
import { registerStream, stopStream } from './track-registry';

const FRAME_INTERVAL_MS = 125; // at most ~8 frames per second
const MAX_FRAME_WIDTH = 1280;

type Problem = CameraProblem | 'decoder-failed';

const PROBLEM_TEXT: Record<Problem, string> = {
  'permission-denied':
    'Camera permission was denied. Allow camera access for this site in your browser settings, or type the ISBN below.',
  'no-camera': 'No usable camera was found on this device. Type the ISBN below instead.',
  unsupported: 'Camera access is not available here (it needs HTTPS). Type the ISBN below instead.',
  failed: 'The camera could not be started. Type the ISBN below instead.',
  'decoder-failed':
    'The barcode reader could not be loaded. Check your connection and reload, or type the ISBN below.',
};

export interface BarcodeScannerScreenProps {
  onScanned: (isbn: string) => void;
  onClose?: () => void;
  /** Use zxing-wasm even if the browser has BarcodeDetector. */
  forceFallback?: boolean;
}

function nextFrame(video: HTMLVideoElement): Promise<void> {
  // Not in every browser's types or implementation yet.
  const withCallback = video as HTMLVideoElement & {
    requestVideoFrameCallback?: (callback: () => void) => number;
  };
  return new Promise((resolve) => {
    if (withCallback.requestVideoFrameCallback) {
      withCallback.requestVideoFrameCallback(() => resolve());
    } else {
      video.addEventListener('playing', () => resolve(), { once: true });
    }
  });
}

function grabFrame(video: HTMLVideoElement): Promise<ImageBitmap> {
  const scale = Math.min(1, MAX_FRAME_WIDTH / video.videoWidth);
  return createImageBitmap(video, {
    resizeWidth: Math.round(video.videoWidth * scale),
    resizeHeight: Math.round(video.videoHeight * scale),
  });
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
    const decoderPromise = createDecoder({ forceFallback });
    decoderPromise.catch(() => undefined);

    const stop = () => {
      stopped = true;
      clearTimeout(timer);
      if (stream) stopStream(stream);
      // Terminates the worker even if it is still loading.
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

      // Scan timer: from the first frame of the camera preview to the accepted result.
      await nextFrame(video);
      const startedAt = performance.now();

      const tick = async () => {
        if (stopped) return;
        const tickStart = performance.now();
        let isbn: string | null = null;
        try {
          if (video.videoWidth > 0) {
            const frame = await grabFrame(video);
            if (stopped) {
              frame.close();
              return;
            }
            const codes = await activeDecoder.decode(frame);
            isbn = codes.map(acceptScannedCode).find((c) => c !== null) ?? null;
          }
        } catch {
          // A single bad frame is not fatal; keep scanning unless we were stopped.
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
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ p: 1 }}>
        <Typography variant="h6">Scan ISBN</Typography>
        <Stack direction="row" spacing={1}>
          {torchAvailable && (
            <Button color="inherit" onClick={toggleTorch} aria-pressed={torchOn}>
              {torchOn ? 'Torch off' : 'Torch on'}
            </Button>
          )}
          {onClose && (
            <IconButton color="inherit" onClick={onClose} aria-label="Close scanner">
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
        <Stack direction="row" spacing={1} alignItems="flex-start">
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
