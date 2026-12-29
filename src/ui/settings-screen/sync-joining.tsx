// Two libraries that both have books, side by side before they become one: the preview of a merge,
// with the library online in the place of a backup (plans/sync/protocol.md, "Joining").
import { DialogContentText } from '@mui/material';
import { useState } from 'react';
import { t, type StringKey } from '../../core/i18n/en';
import { ts } from '../../core/i18n/sync';
import type { MergeChoices } from '../../core/helpers/merge/merge-library';
import type { JoinPreview } from '../../logic/sync/sync-store';
import { MergeDialog, Part, type MergeWords } from './merge-dialog';
import { nameOf } from './merge-text';

const words = (): MergeWords => ({
  title: ts('bookshelf_sync_join_title'),
  nothing: ts('bookshelf_sync_join_nothing'),
  newTrashed: (count) => ts('bookshelf_sync_join_new_trashed', [count]),
  twoVersions: (count) => ts('bookshelf_sync_join_two_versions', [count]),
  inTrash: (count) => ts('bookshelf_sync_join_in_trash', [count]),
  goalsTheirs: (goals) => ts('bookshelf_sync_join_goals_theirs', [goals]),
  questionsHow: ts('bookshelf_sync_join_questions_how'),
  inOther: (details) => ts('bookshelf_sync_join_online', [details]),
});

/** Deleted on another device, and not the same as a book online: they go to the trash here. */
function deletedElsewhere({ prepared, choices }: JoinPreview) {
  const matched = new Set([...prepared.merge.matches.sure.values(), ...choices.answers.values()]);
  return prepared.deletedOnline.filter((book) => !matched.has(book) && !book.deleted);
}

export function JoinDialog({
  preview,
  copyNote,
  blocked,
  onChoose,
  onCancel,
  onConfirm,
  onClosed,
}: {
  /** Null: closed. */
  preview: JoinPreview | null;
  copyNote: string | null;
  blocked: StringKey | null;
  onChoose: (choices: MergeChoices) => void;
  onCancel: () => void;
  onConfirm: () => void;
  onClosed: () => void;
}) {
  // What it showed stays while it fades out.
  const [last, setLast] = useState(preview);
  if (preview !== null && preview !== last) setLast(preview);
  if (!last) return null;
  const deleted = deletedElsewhere(last);
  return (
    <MergeDialog
      open={preview !== null}
      words={words()}
      always
      request={{ prepared: last.prepared.merge, choices: last.choices }}
      onChoose={onChoose}
      more={
        <>
          {deleted.length > 0 && (
            <Part
              title={ts('bookshelf_sync_join_deleted', [deleted.length])}
              lines={deleted.map(nameOf)}
            />
          )}
          {last.again && (
            <DialogContentText role="status" sx={{ fontWeight: 'bold' }}>
              {ts('bookshelf_sync_join_again')}
            </DialogContentText>
          )}
          <DialogContentText>{ts('bookshelf_sync_join_sends')}</DialogContentText>
        </>
      }
      note={last.skipSafetyCopy ? t('bookshelf_restore_without_copy_warning') : copyNote}
      action={ts(
        last.skipSafetyCopy ? 'bookshelf_sync_join_without_copy' : 'bookshelf_sync_join_action',
      )}
      blocked={blocked}
      onCancel={onCancel}
      onConfirm={onConfirm}
      onClosed={() => {
        setLast(null); // a whole library
        onClosed();
      }}
    />
  );
}
