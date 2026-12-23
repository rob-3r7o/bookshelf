// Zipping and unzipping off the main thread. A worker that crashes, cannot be started or is
// aborted rejects the call, so whoever holds the library lock releases it.
import {
  ARCHIVE_LIMITS,
  unzipWithin,
  zipEntries,
  ZipError,
  zipErrorOf,
  type ArchiveLimits,
  type ZipEntry,
  type ZipFiles,
} from './zip-core';
import { BackupError } from './backup-general';
import type { ZipRequest, ZipResponse } from './zip-messages';

const defaultWorker = () =>
  new Worker(new URL('./zip-worker.ts', import.meta.url), { type: 'module' });

export interface ZipOptions {
  signal?: AbortSignal | undefined;
  createWorker?: () => Worker;
}

function inWorker(
  request: ZipRequest,
  transfer: ArrayBuffer[],
  { signal, createWorker = defaultWorker }: ZipOptions,
): Promise<ZipResponse & { ok: true }> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    let worker: Worker;
    try {
      worker = createWorker();
    } catch (e) {
      reject(new ZipError('failed', e instanceof Error ? e.message : String(e)));
      return;
    }
    const end = (settle: () => void) => {
      signal?.removeEventListener('abort', onAbort);
      worker.terminate();
      settle();
    };
    const fail = (message: string) => end(() => reject(new ZipError('failed', message)));
    const onAbort = () => end(() => reject(signal!.reason as Error));
    signal?.addEventListener('abort', onAbort);
    worker.onmessage = ({ data }: MessageEvent<ZipResponse>) =>
      end(() => {
        if (data.ok) resolve(data);
        else reject(new ZipError(data.reason, data.message));
      });
    worker.onerror = (e) => fail(e.message || 'the zip worker stopped');
    worker.onmessageerror = () => fail('the zip worker sent an unreadable reply');
    try {
      worker.postMessage(request, transfer);
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e));
    }
  });
}

const hasWorkers = (opts: ZipOptions) => opts.createWorker !== undefined || 'Worker' in globalThis;

/** Takes the entries' buffers (they are moved to the worker, not copied). */
export async function zipArchive(
  entries: Record<string, ZipEntry>,
  opts: ZipOptions = {},
): Promise<Uint8Array> {
  if (!hasWorkers(opts)) return zipEntries(entries); // Node tests
  const buffers = new Set(Object.values(entries).map((e) => e.bytes.buffer as ArrayBuffer));
  const response = await inWorker({ op: 'zip', entries }, [...buffers], opts);
  if (response.op !== 'zip') throw new ZipError('failed', 'unexpected reply');
  return response.bytes;
}

/** A `Blob` (a picked file) is read inside the worker, without a copy on the main thread. */
export async function unzipArchive(
  source: Uint8Array | Blob,
  limits: Partial<ArchiveLimits> = {},
  opts: ZipOptions = {},
): Promise<ZipFiles> {
  const all = { ...ARCHIVE_LIMITS, ...limits };
  if ((source instanceof Blob ? source.size : source.length) > all.totalBytes)
    throw new ZipError('too-large', 'The file is larger than a library can be.');
  if (!hasWorkers(opts)) {
    // Node tests
    const read =
      source instanceof Blob ? source.arrayBuffer().then((b) => new Uint8Array(b)) : source;
    return unzipWithin(
      await Promise.resolve(read).catch((e: unknown) => Promise.reject(zipErrorOf(e))),
      all,
    );
  }
  const response = await inWorker({ op: 'unzip', source, limits: all }, [], opts);
  if (response.op !== 'unzip') throw new ZipError('failed', 'unexpected reply');
  return response.files;
}

/** The error of a failed zip or unzip, with a code for the screens; others are returned as is. */
export function backupErrorOfZip(e: unknown): unknown {
  if (!(e instanceof ZipError)) return e;
  const options = { cause: e };
  if (e.reason === 'not-a-zip')
    return new BackupError(
      'not-a-zip',
      'This file is not a valid backup (not a zip archive).',
      [],
      options,
    );
  if (e.reason !== 'failed') return new BackupError(e.reason, e.message, [], options);
  return new BackupError(
    'zip-failed',
    `The backup could not be compressed or expanded: ${e.message}`,
    [],
    options,
  );
}
