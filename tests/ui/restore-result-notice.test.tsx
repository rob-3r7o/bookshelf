// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { JobReport } from '../../src/logic/library-job-store';
import { BackupError } from '../../src/core/helpers/backup/backup-general';
import { renderRoutes } from './helpers/app-harness';

await import('../../src/ui/settings-screen/settings-backup-screen');

const done = (coversMissing: number[]): JobReport => ({
  status: 'done',
  kind: 'restore',
  from: 'file',
  report: {
    books: 3,
    covers: 1,
    skipped: [],
    coversMissing,
    uuidsRegenerated: 0,
    genresDamaged: 0,
    challenges: 'kept',
    settings: false,
    revision: 1,
  },
});
const failure: JobReport = {
  status: 'failed',
  kind: 'restore',
  error: new BackupError('storage-full', 'full'),
  source: { from: 'safety-copy' },
};

function restoreEnds(path: string, report: JobReport) {
  const app = renderRoutes([path]);
  act(() => app.stores.jobs.setState({ job: { kind: 'restore' }, report: null }));
  act(() => app.stores.jobs.setState({ job: null, report }));
  return app;
}

afterEach(cleanup);

describe('the end of a restore', () => {
  it('a failure is told on another screen, with a way to the details', async () => {
    const { router } = restoreEnds('/trash', failure);
    const dialog = await screen.findByRole('dialog', { name: 'The restore failed' });
    expect(dialog.textContent).toContain('Your library was not changed.');
    fireEvent.click(screen.getByRole('button', { name: 'Show details' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/backup'));
    expect(await screen.findByTestId('job-error')).toBeTruthy();
  });

  it('missing covers are told too, plain success only in a message', async () => {
    restoreEnds('/trash', done([4, 5]));
    const dialog = await screen.findByRole('dialog', { name: /some covers are missing/ });
    expect(dialog.textContent).toContain('Books whose cover is not in the backup: 2');
  });

  it('plain success is a short message', async () => {
    restoreEnds('/trash', done([]));
    expect(await screen.findByText('Restoration successful')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('the backup page shows its own failure, without a dialog', async () => {
    const app = renderRoutes(['/settings/backup']);
    await screen.findByRole('heading', { level: 1 });
    act(() => app.stores.jobs.setState({ job: { kind: 'restore' }, report: null }));
    act(() => app.stores.jobs.setState({ job: null, report: failure }));
    expect(await screen.findByTestId('job-error')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

it('the end of a merge is a message on another screen, and only the report on the backup page', async () => {
  const failed = { status: 'failed', kind: 'merge', error: new Error('x') } as unknown as JobReport;
  const ends = (app: ReturnType<typeof renderRoutes>, report: JobReport) => {
    act(() => app.stores.jobs.setState({ job: { kind: 'merge' }, report: null }));
    act(() => app.stores.jobs.setState({ job: null, report }));
  };
  const app = renderRoutes(['/trash']);
  ends(app, failed);
  expect(await screen.findByText('Merging did not work. The backup page says why.')).toBeTruthy();
  cleanup();
  const page = renderRoutes(['/settings/backup']);
  await screen.findByRole('heading', { level: 1 });
  ends(page, failed);
  expect(await screen.findByTestId('job-error')).toBeTruthy();
  expect(screen.queryByText('Merging did not work. The backup page says why.')).toBeNull();
});
