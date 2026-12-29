// What the last merge did, beside the reports of backup-result.tsx.
import { Alert, Link as MuiLink } from '@mui/material';
import { Link } from 'react-router';
import type { MergeReport } from '../../core/helpers/backup/backup-merge';
import { t } from '../../core/i18n/en';
import { tm } from '../../core/i18n/merge';
import { paths } from '../app-shell/routes';
import { Lines } from './backup-result';

export function MergeDone({
  report,
  onClose,
  title = t('bookshelf_merged'),
  goalsText = tm('bookshelf_merge_goals_changed'),
  trashedText = (count) => tm('bookshelf_merge_new_trashed', [count]),
}: {
  report: MergeReport;
  onClose: () => void;
  title?: string;
  goalsText?: string;
  trashedText?: (count: number) => string;
}) {
  const { added, trashed, changed, equal, covers, otherCovers, otherVersions, goals } = report;
  return (
    <Alert
      severity="success"
      role="group"
      aria-label={title}
      data-testid="merge-report"
      onClose={onClose}
      slotProps={{ closeButton: { 'aria-label': t('bookshelf_close') } }}
      sx={{ '& .MuiAlert-message': { minWidth: 0, flex: 1 } }}
    >
      <Lines>
        <div>{title}</div>
        <div>{tm('bookshelf_merge_new', [added])}</div>
        {trashed > 0 && <div>{trashedText(trashed)}</div>}
        <div>{tm('bookshelf_merge_changed', [changed])}</div>
        <div>{tm('bookshelf_merge_equal', [equal])}</div>
        {covers > 0 && <div>{t('bookshelf_report_covers', [covers])}</div>}
        {otherCovers > 0 && <div>{tm('bookshelf_merge_other_covers', [otherCovers])}</div>}
        {goals && <div>{goalsText}</div>}
        {otherVersions.length > 0 && (
          <>
            <div>{tm('bookshelf_merge_other_versions', [otherVersions.length])}</div>
            <ul style={{ margin: 0 }}>
              {otherVersions.map(({ id, title }) => (
                <li key={id}>
                  <MuiLink component={Link} to={paths.book(id)} color="inherit">
                    {title || `#${id}`}
                  </MuiLink>
                </li>
              ))}
            </ul>
          </>
        )}
      </Lines>
    </Alert>
  );
}
