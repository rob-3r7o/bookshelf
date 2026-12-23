// Whether Home has the backup reminder banner (plans/phase-5a.md P5A-11).
import { useState } from 'react';
import { useBackupReminder } from '../app-shell/app-stores';

/**
 * Whether this visit of Home has the banner. It is decided when the list is first shown: a banner
 * arriving later would move the books under the pointer. So the list is ready (`listReady`) only
 * once the reminder has read the library, and after that the banner can only go away.
 */
export function useBackupReminderBanner(libraryReady: boolean, books: number) {
  const due = useBackupReminder((s) => s.due);
  const reading = useBackupReminder((s) => s.reading);
  const listReady = libraryReady && !reading;
  const [offered, setOffered] = useState<boolean | null>(null);
  // Set during render, so that the first frame with the list already has the banner.
  if (listReady && offered === null) setOffered(due && books > 0);
  else if (offered && (!due || books === 0)) setOffered(false);
  return { listReady, show: listReady && offered === true && due && books > 0 };
}
