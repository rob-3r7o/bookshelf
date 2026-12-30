// The dialogs of the bulk edits: fetched, all together, when the first is opened. The app's first
// script has no room for them.
import { lazy } from 'react';
import { DialogLoadError, loadScreen } from '../../app-shell/screen-load-error';

const load = () => loadScreen(() => import('./bulk-edit-dialogs'), DialogLoadError);

export const BulkFormatDialog = lazy(async () => ({ default: (await load()).BulkFormatDialog }));
export const BulkTextDialog = lazy(async () => ({ default: (await load()).BulkTextDialog }));
export const BulkDeleteDialog = lazy(async () => ({ default: (await load()).BulkDeleteDialog }));
