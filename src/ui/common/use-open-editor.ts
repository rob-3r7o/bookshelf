import { useLayoutEffect } from 'react';
import { openEditor } from '../../logic/open-editors';

/** While something is written here, syncing changes no book (logic/open-editors.ts). */
export const useOpenEditor = (open = true) =>
  useLayoutEffect(() => (open ? openEditor() : undefined), [open]);
