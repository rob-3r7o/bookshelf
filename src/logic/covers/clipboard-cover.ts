// "Paste cover" (plans/phase-11.md, decision 7).
import type { DecodeImage } from '../open-library/decode-image';
import type { ClipboardCover } from './types';

export interface ClipboardDeps {
  /** Defaults to `navigator.clipboard`. */
  clipboard?: Pick<Clipboard, 'read'> | null;
  fetch?: typeof fetch;
  decode?: DecodeImage;
  /** Stops the download of an address. */
  signal?: AbortSignal;
}

/** Call it straight in the click: `clipboard.read()` is its first step. */
export function readClipboardCover(deps?: ClipboardDeps): Promise<ClipboardCover> {
  throw new Error(`not built yet: ${String(deps?.signal?.aborted)}`);
}
