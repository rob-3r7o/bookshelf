// Dev route #/dev/scanner: the scanner screen plus test hooks (dev-tools builds only).
import { Button, Stack, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import { BarcodeScannerScreen } from '../ui/barcode-scanner-screen/barcode-scanner-screen';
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

export default function ScannerPage() {
  const [open, setOpen] = useState(true);
  const [isbn, setIsbn] = useState<string | null>(null);
  const forceFallback = new URLSearchParams(location.search).get('decoder') === 'zxing';

  useEffect(installScannerHooks, []);

  return (
    <>
      {open ? (
        <>
          {isbn && (
            <Typography data-testid="scanned-isbn" sx={{ p: 1 }}>
              {isbn}
            </Typography>
          )}
          <BarcodeScannerScreen
            forceFallback={forceFallback}
            onScanned={setIsbn}
            onClose={() => setOpen(false)}
          />
        </>
      ) : (
        <Stack spacing={2} sx={{ p: 3 }}>
          <Typography data-testid="scanner-closed">Scanner closed</Typography>
          <Button
            variant="contained"
            sx={{ alignSelf: 'start' }}
            onClick={() => {
              setIsbn(null);
              setOpen(true);
            }}
          >
            Open scanner
          </Button>
        </Stack>
      )}
    </>
  );
}
