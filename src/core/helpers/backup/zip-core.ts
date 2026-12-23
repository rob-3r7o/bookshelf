// Zip work shared by the worker and by Node tests, with the limits for archives we open
// (plans/phase-5a.md contract 6). No Dart equivalent.
import { unzipSync, zipSync, type Zippable } from 'fflate';

export type ZipFiles = Record<string, Uint8Array>;

export interface ZipEntry {
  bytes: Uint8Array;
  /** Stored, not compressed: covers are JPEGs. */
  store: boolean;
}

/** Bounds against damaged or hostile files, far above a real library (3,000 covers ≈ 200 MB). */
export const ARCHIVE_LIMITS = {
  /** Expanded size of all entries, and size of the file itself. */
  totalBytes: 1024 ** 3,
  entries: 100_000,
  /** Largest entry that is not a cover, in v5 archives. v3/v4 keep covers inside such entries. */
  textBytes: 200 * 1024 ** 2,
} as const;
export type ArchiveLimits = Record<keyof typeof ARCHIVE_LIMITS, number>;

export type ZipFailure = 'not-a-zip' | 'too-large' | 'file-unreadable' | 'failed';

export class ZipError extends Error {
  override readonly name = 'ZipError';
  constructor(
    readonly reason: ZipFailure,
    message: string,
  ) {
    super(message);
  }
}

/** fflate's own errors (damaged data) carry a numeric code; others are e.g. failed allocations. */
export function zipErrorOf(e: unknown): ZipError {
  if (e instanceof ZipError) return e;
  const message = e instanceof Error ? e.message : String(e);
  // A DOMException has a numeric code too: the picked file changed, is gone or is offline.
  if (e instanceof DOMException)
    return new ZipError(
      ['NotReadableError', 'NotFoundError'].includes(e.name) ? 'file-unreadable' : 'failed',
      message,
    );
  const damaged = typeof (e as { code?: unknown } | null)?.code === 'number';
  return new ZipError(damaged ? 'not-a-zip' : 'failed', message);
}

/** Throws when an entry takes the archive over a limit. */
function limitChecker(limits: ArchiveLimits): (name: string, bytes: number) => void {
  let entries = 0;
  let total = 0;
  return (name, bytes) => {
    entries++;
    total += bytes;
    if (
      entries > limits.entries ||
      total > limits.totalBytes ||
      (bytes > limits.textBytes && !/^\d+\.jpg$/.test(name))
    )
      throw new ZipError('too-large', `The archive is larger than a library can be (${name}).`);
  };
}

/** Checks the sizes in the zip directory first, so an archive over a limit is never expanded. */
export function unzipWithin(bytes: Uint8Array, limits: ArchiveLimits): ZipFiles {
  const check = limitChecker(limits);
  try {
    unzipSync(bytes, {
      filter: ({ name, size, originalSize }) => {
        // A stored entry expands to `size` bytes, whatever it claims.
        check(name, Math.max(size, originalSize));
        return false;
      },
    });
    return unzipSync(bytes);
  } catch (e) {
    throw zipErrorOf(e);
  }
}

/** Same limits as for opening: a backup that could not be restored must not be made. */
export function zipEntries(
  entries: Record<string, ZipEntry>,
  limits: ArchiveLimits = ARCHIVE_LIMITS,
): Uint8Array {
  const check = limitChecker(limits);
  for (const [name, { bytes }] of Object.entries(entries)) check(name, bytes.length);
  const files: Zippable = {};
  for (const [name, { bytes, store }] of Object.entries(entries))
    files[name] = [bytes, { level: store ? 0 : 6 }];
  try {
    const zip = zipSync(files);
    if (zip.length > limits.totalBytes)
      throw new ZipError('too-large', 'The archive is larger than a library can be.');
    return zip;
  } catch (e) {
    throw zipErrorOf(e);
  }
}
