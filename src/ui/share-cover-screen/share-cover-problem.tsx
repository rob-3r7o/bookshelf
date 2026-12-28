// Why there is no shared picture to choose a book for (plans/phase-11.md decision 9).
import { Alert } from '@mui/material';
import { ts } from '../../core/i18n/share-cover';

/** `size`, `storage`: from the service worker; `missed`: it got to the host instead. */
export type SharedProblem = 'gone' | 'size' | 'storage' | 'missed';

/** As in service-worker/share-target.js. */
const MAX_MB = 15;

const text = (problem: SharedProblem): string => {
  switch (problem) {
    case 'size':
      return ts('bookshelf_share_cover_too_big', [MAX_MB]);
    case 'storage':
      return ts('bookshelf_share_cover_not_stored');
    case 'missed':
      return ts('bookshelf_share_cover_missed');
    case 'gone':
      return ts('bookshelf_share_cover_gone');
  }
};

export const ShareCoverProblem = ({ problem }: { problem: SharedProblem }) => (
  <Alert severity="info" sx={{ m: 1.5 }} data-testid="share-cover-problem">
    {text(problem)}
  </Alert>
);
