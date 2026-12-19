// The signal-aware downloader the edit-book store receives (contract 4): the two jobs a prefilled
// form runs after it opens.
import {
  downloadCover,
  type CoverDeps,
  type CoverDownloadResult,
  type CoverTarget,
} from './download-cover';
import { fetchDescription, type DescriptionResult } from './fetch-description';

export interface OpenLibraryDownloader {
  downloadCover(target: CoverTarget, signal: AbortSignal): Promise<CoverDownloadResult>;
  fetchDescription(work: string, signal: AbortSignal): Promise<DescriptionResult>;
}

export function createOpenLibraryDownloader(
  base: Omit<CoverDeps, 'signal'> = {},
): OpenLibraryDownloader {
  return {
    downloadCover: (target, signal) => downloadCover(target, { ...base, signal }),
    fetchDescription: (work, signal) => fetchDescription(work, { ...base, signal }),
  };
}
