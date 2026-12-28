// Saves a file where the reader wants it, as Dart's write to a chosen folder does
// (lib/core/helpers/backup/backup_export.dart, `createLocalBackup`). Chrome, Edge and their
// relatives open the system's "Save as" window; Firefox and Safari have none for a page to open, so
// there it is a normal download.
import { downloadFile } from './download-file';

type SavePicker = (options: {
  id: string;
  suggestedName: string;
  types: { accept: Record<string, string[]> }[];
}) => Promise<FileSystemFileHandle>;

const picker = () => (window as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;

export const canChoosePlace = (): boolean => typeof picker() === 'function';

export type SaveResult =
  /** `name`: what the reader called it. */
  | { status: 'saved'; name: string }
  /** Handed to the browser, which does not say what became of it. */
  | { status: 'downloaded'; /** There is a window, but it did not open. */ instead: boolean }
  | { status: 'cancelled' }
  | { status: 'failed' };

/** Call it from a click: the window only opens then. */
export async function saveFile(blob: Blob, name: string): Promise<SaveResult> {
  const open = picker();
  if (!open) {
    downloadFile(blob, name);
    return { status: 'downloaded', instead: false };
  }
  let handle: FileSystemFileHandle;
  try {
    handle = await open.call(window, {
      id: 'bookshelf-export', // opens in the folder used last time
      suggestedName: name,
      types: [
        {
          accept: {
            [blob.type || 'application/octet-stream']: [name.slice(name.lastIndexOf('.'))],
          },
        },
      ],
    });
  } catch (error) {
    if ((error as { name?: unknown } | null)?.name === 'AbortError') return { status: 'cancelled' };
    // Not allowed here: better in the downloads than not at all, and the reader is told.
    console.warn('No save window', error);
    downloadFile(blob, name);
    return { status: 'downloaded', instead: true };
  }
  try {
    // Written beside the chosen file and put in its place by `close`: a failure leaves an older
    // backup of that name as it was.
    const writable = await handle.createWritable();
    try {
      await writable.write(blob);
      await writable.close();
    } catch (error) {
      await writable.abort().catch(() => undefined);
      throw error;
    }
    return { status: 'saved', name: handle.name };
  } catch (error) {
    console.warn('File not saved', error);
    return { status: 'failed' };
  }
}
