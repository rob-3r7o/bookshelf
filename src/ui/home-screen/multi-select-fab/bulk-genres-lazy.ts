// The dialog brings the form's field for genres with it: it is fetched when it is first opened.
import { lazy } from 'react';
import { DialogLoadError, loadScreen } from '../../app-shell/screen-load-error';

export const BulkGenresDialog = lazy(async () => ({
  default: (await loadScreen(() => import('./bulk-genres-dialog'), DialogLoadError))
    .BulkGenresDialog,
}));
