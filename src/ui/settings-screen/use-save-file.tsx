// One "Save as" at a time, and the line that says how it went.
import { Typography } from '@mui/material';
import { useRef, useState, type ReactNode } from 'react';
import { tf } from '../../core/i18n/save-file';
import { isolate } from '../common/rtl';
import { saveFile, type SaveResult } from './save-file';

export function useSaveFile(): {
  saving: boolean;
  /** True when the file was written, or handed to the browser's downloads. */
  save: (blob: Blob, name: string) => Promise<boolean>;
  /** About the last file saved; `of`: only if it was this one. */
  message: (of?: Blob | null) => ReactNode;
} {
  const running = useRef(false);
  const [saving, setSaving] = useState(false);
  const [last, setLast] = useState<{ blob: Blob; result: SaveResult } | null>(null);

  const save = async (blob: Blob, name: string) => {
    if (running.current) return false; // a second click while the window is open
    running.current = true;
    setSaving(true);
    setLast(null);
    try {
      const result = await saveFile(blob, name);
      setLast({ blob, result });
      return result.status === 'saved' || result.status === 'downloaded';
    } finally {
      running.current = false;
      setSaving(false);
    }
  };

  const message = (of?: Blob | null) => {
    if (!last || (of !== undefined && of !== last.blob)) return null;
    const { result } = last;
    if (result.status === 'cancelled') return null;
    if (result.status === 'downloaded' && !result.instead) return null;
    return (
      <Typography
        variant="body2"
        role={result.status === 'failed' ? 'alert' : 'status'}
        sx={{ mt: 1, overflowWrap: 'anywhere' }}
      >
        {result.status === 'failed'
          ? tf('bookshelf_save_as_failed')
          : result.status === 'saved'
            ? tf('bookshelf_save_done', [isolate(result.name)])
            : tf('bookshelf_save_downloaded')}
      </Typography>
    );
  };

  return { saving, save, message };
}
