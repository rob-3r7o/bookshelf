// Dev route #/dev/scanner: the scanner screen plus test hooks (dev-tools builds only).
import { Button, Stack, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { ScannerDialog } from '../ui/barcode-scanner-screen/scanner-dialog';
import { createDecoder } from '../ui/barcode-scanner-screen/create-decoder';
import { acceptScannedCode } from '../ui/barcode-scanner-screen/isbn';
import { activeTrackCount } from '../ui/barcode-scanner-screen/track-registry';

export interface ScannerTestHooks {
  /** Camera tracks that are still live. Must be 0 after the scanner closes. */
  activeTrackCount: () => number;
  /** Decodes a still image the way the scanner does; returns accepted ISBNs and all EAN-13 reads. */
  decodeStill: (
    image: { width: number; height: number; data: number[] },
    options: { forceFallback: boolean },
  ) => Promise<{ kind: string; read: string[]; accepted: string[] }>;
}

declare global {
  interface Window {
    __scanner?: ScannerTestHooks;
  }
}

function installScannerHooks(): void {
  window.__scanner = {
    activeTrackCount,
    decodeStill: async (image, options) => {
      const decoder = await createDecoder(options);
      try {
        const pixels = new Uint8ClampedArray(image.data);
        const read = await decoder.decode(new ImageData(pixels, image.width, image.height));
        const accepted = read.map(acceptScannedCode).filter((c) => c !== null);
        return { kind: decoder.kind, read, accepted };
      } finally {
        decoder.dispose();
      }
    },
  };
}

function ScannerPageContent() {
  // ?open=0 starts closed (specs that need to open it themselves).
  const [open, setOpen] = useState(new URLSearchParams(location.search).get('open') !== '0');
  const [isbn, setIsbn] = useState<string | null>(null);
  const forceFallback = new URLSearchParams(location.search).get('decoder') === 'zxing';

  useEffect(installScannerHooks, []);

  return (
    <Stack spacing={2} sx={{ p: 3 }}>
      {isbn && <Typography data-testid="scanned-isbn">{isbn}</Typography>}
      {!open && <Typography data-testid="scanner-closed">Scanner closed</Typography>}
      <Button
        id="open-scanner"
        variant="contained"
        sx={{ alignSelf: 'start' }}
        onClick={() => {
          setIsbn(null);
          setOpen(true);
        }}
      >
        Open scanner
      </Button>
      <ScannerDialog
        open={open}
        forceFallback={forceFallback}
        returnFocusTo={() => document.getElementById('open-scanner')}
        onScanned={setIsbn}
        onClose={() => setOpen(false)}
      />
    </Stack>
  );
}

// The page lives outside the app's router (App picks it by the URL hash), but the dialog's
// browser-Back handling needs a data router, so the page brings its own.
export default function ScannerPage() {
  // Created in an effect, so that React's double effect run disposes a router nobody uses.
  const [router, setRouter] = useState<ReturnType<typeof createBrowserRouter> | null>(null);
  useEffect(() => {
    const created = createBrowserRouter([{ path: '*', element: <ScannerPageContent /> }]);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the router must outlive only the effect run that created it
    setRouter(created);
    return () => created.dispose();
  }, []);
  return router && <RouterProvider router={router} />;
}
