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

export type ZipFailure = 'not-a-zip' | 'too-large' | 'failed';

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
  const damaged = typeof (e as { code?: unknown } | null)?.code === 'number';
  return new ZipError(damaged ? 'not-a-zip' : 'failed', e instanceof Error ? e.message : String(e));
}

/** Checks the sizes in the zip directory first, so an archive over a limit is never expanded. */
export function unzipWithin(bytes: Uint8Array, limits: ArchiveLimits): ZipFiles {
  let entries = 0;
  let total = 0;
  try {
    unzipSync(bytes, {
      filter: ({ name, size, originalSize }) => {
        // A stored entry expands to `size` bytes, whatever it claims.
        const expanded = Math.max(size, originalSize);
        entries++;
        total += expanded;
        if (
          entries > limits.entries ||
          total > limits.totalBytes ||
          (expanded > limits.textBytes && !/^\d+\.jpg$/.test(name))
        )
          throw new ZipError('too-large', `The archive is larger than a library can be (${name}).`);
        return false;
      },
    });
    return unzipSync(bytes);
  } catch (e) {
    throw zipErrorOf(e);
  }
}

export function zipEntries(entries: Record<string, ZipEntry>): Uint8Array {
  const files: Zippable = {};
  for (const [name, { bytes, store }] of Object.entries(entries))
    files[name] = [bytes, { level: store ? 0 : 6 }];
  try {
    return zipSync(files);
  } catch (e) {
    throw zipErrorOf(e);
  }
}
