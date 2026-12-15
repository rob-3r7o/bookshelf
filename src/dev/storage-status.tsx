import { Alert, Button, Stack, Typography } from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import { currentCoverGeneration } from '../core/helpers/backup/backup-general';
import { useDatabase } from '../database/database-context';
import { PERSIST_RESULT_KEY } from '../database/storage-persistence';
import { ChallengeStorage } from '../logic/bloc/challenge-bloc/challenge-storage';
import { OpfsCoverStore } from '../resources/cover-store';
import { libraryFingerprint } from './library-fingerprint';

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

type Snapshot = {
  fingerprint: string;
  books: number;
  total: number;
  challenges: number;
  covers: number;
  lastWrite: string | null;
};

export default function StorageStatus() {
  const db = useDatabase();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState('');
  const [estimate, setEstimate] = useState<{ usage?: number; quota?: number } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [copied, setCopied] = useState(false);
  const standalone =
    matchMedia('(display-mode: standalone)').matches ||
    ('standalone' in navigator && navigator.standalone === true);

  const compute = useCallback(async (): Promise<Snapshot> => {
    const [rows, challengeList, generation, fingerprint] = await Promise.all([
      db.select(
        'SELECT COUNT(*) AS total, SUM(CASE WHEN deleted = 0 THEN 1 ELSE 0 END) AS active, MAX(date_modified) AS lastWrite FROM booksTable',
      ),
      new ChallengeStorage(db).list(),
      currentCoverGeneration(db),
      libraryFingerprint(db),
    ]);
    const coverStore = new OpfsCoverStore();
    const coverRows = await db.select('SELECT id FROM booksTable WHERE has_cover = 1 ORDER BY id');
    let covers = 0;
    for (const row of coverRows) {
      if (typeof row.id === 'number' && (await coverStore.read(generation, row.id))) covers++;
    }
    return {
      fingerprint,
      books: Number(rows[0]?.active ?? 0),
      total: Number(rows[0]?.total ?? 0),
      challenges: challengeList.length,
      covers,
      lastWrite: typeof rows[0]?.lastWrite === 'string' ? rows[0].lastWrite : null,
    };
  }, [db]);
  const recompute = useCallback(
    () => compute().then(setSnapshot, (e: unknown) => setError(errorText(e))),
    [compute],
  );

  useEffect(() => {
    let live = true;
    void compute().then(
      (snap) => live && setSnapshot(snap),
      (e: unknown) => live && setError(errorText(e)),
    );
    const storage = navigator.storage;
    if (typeof storage?.persisted === 'function') {
      void storage
        .persisted()
        .then(setPersisted)
        .catch(() => setPersisted(null));
    }
    if (typeof storage?.estimate === 'function') {
      void storage
        .estimate()
        .then(setEstimate)
        .catch(() => setEstimate(null));
    }
    return () => {
      live = false;
    };
  }, [compute]);

  const copy = async () => {
    if (!snapshot) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable');
      await navigator.clipboard.writeText(snapshot.fingerprint.slice(0, 16));
      setCopied(true);
      setError('');
    } catch (e) {
      setCopied(false);
      setError(`Could not copy fingerprint: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <Stack component="main" spacing={1.5} sx={{ p: 2, maxWidth: 720, mx: 'auto' }}>
      <Typography variant="h4">Storage status</Typography>
      <a href="#/dev">Dev screens</a>
      {error && <Alert severity="error">{error}</Alert>}
      <Typography>
        Persistence request result: {localStorage.getItem(PERSIST_RESULT_KEY) ?? 'not recorded'}
      </Typography>
      <Typography>
        Live persistent storage: {persisted === null ? 'unavailable' : persisted ? 'yes' : 'no'}
      </Typography>
      <Typography>
        Storage estimate:{' '}
        {estimate
          ? `${formatBytes(estimate.usage)} used of ${formatBytes(estimate.quota)}`
          : 'unavailable'}
      </Typography>
      <Typography>Installed PWA mode: {standalone ? 'yes' : 'no'}</Typography>
      <Typography>Database: {JSON.stringify(db.info)}</Typography>
      {snapshot && (
        <>
          <Typography>
            Books: {snapshot.books} active / {snapshot.total} total
          </Typography>
          <Typography>Challenges: {snapshot.challenges}</Typography>
          <Typography>Cover files in current generation: {snapshot.covers}</Typography>
          <Typography>Last book write: {snapshot.lastWrite ?? 'none'}</Typography>
          <Typography variant="h3" data-testid="library-fingerprint">
            {snapshot.fingerprint.slice(0, 16)}
          </Typography>
          <Button onClick={() => void copy()}>{copied ? 'Copied' : 'Copy'}</Button>
        </>
      )}
      <Button
        variant="contained"
        onClick={() => {
          setError('');
          void recompute();
        }}
      >
        Recompute
      </Button>
    </Stack>
  );
}

function formatBytes(n: number | undefined): string {
  return n === undefined
    ? 'unknown'
    : n < 1024
      ? `${n} B`
      : n < 1024 ** 2
        ? `${(n / 1024).toFixed(1)} KB`
        : `${(n / 1024 ** 2).toFixed(1)} MB`;
}
