import type { ArchiveLimits, ZipEntry, ZipFailure, ZipFiles } from './zip-core';

export type ZipRequest =
  | { op: 'zip'; entries: Record<string, ZipEntry> }
  | { op: 'unzip'; source: Uint8Array | Blob; limits: ArchiveLimits };

export type ZipResponse =
  | { ok: true; op: 'zip'; bytes: Uint8Array }
  | { ok: true; op: 'unzip'; files: ZipFiles }
  | { ok: false; reason: ZipFailure; message: string };
