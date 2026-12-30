// What the screens of a run say about it (./lookup-run-parts.tsx), and what of it is read out. No Dart
// counterpart.
import { useState } from 'react';
import { plural, t } from '../../core/i18n/en';
import { THROTTLE_WAIT_MS } from '../../logic/lookup-run';
import { isActive, type LookupRunState } from '../../logic/lookup-run-store';

/** What differs from one kind of run to the other. */
export interface RunTexts {
  running: string;
  waitingOnline: string;
  finished: string;
  cancelled: string;
  failed: string;
  /** Before a new run can start. */
  offline: string;
  /** Takes the count. */
  found: (count: number) => string;
  notFound: (count: number) => string;
}

/** For every phase; a wait of known length has its own text, with the time. */
export function statusText(phase: LookupRunState['phase'], texts: RunTexts): string | null {
  switch (phase) {
    case 'idle':
      return null;
    case 'running':
      return texts.running;
    case 'waiting':
      return texts.waitingOnline;
    case 'rate-limited':
      return t('bookshelf_covers_rate_limited');
    case 'finished':
      return texts.finished;
    case 'cancelled':
      return texts.cancelled;
    case 'restored':
      return t('bookshelf_covers_restored');
    case 'failed':
      return texts.failed;
  }
}

/** Phase changes and the result are announced; not every book, nor every second of the countdown. */
export function useRunAnnouncement(
  { phase, progress }: Pick<LookupRunState, 'phase' | 'progress'>,
  online: boolean,
  texts: RunTexts,
): string {
  const [shownAt] = useState(Date.now);
  const until = progress?.wait?.until ?? null;
  const active = isActive({ phase });
  return [
    phase === 'waiting' && until !== null
      ? t('bookshelf_covers_waiting', [
          plural('minute', Math.ceil(Math.min(THROTTLE_WAIT_MS, until - shownAt) / 60_000)),
        ])
      : statusText(phase, texts),
    !active && phase !== 'idle' && progress ? texts.found(progress.found) : null,
    !active && !online ? texts.offline : null,
  ]
    .filter((part) => part !== null)
    .join(' ');
}
