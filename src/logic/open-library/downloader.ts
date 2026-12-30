// The signal-aware downloader the edit-book store receives (contract 4): the two jobs a prefilled
// form runs after it opens.
import {
  downloadCover,
  type CoverDeps,
  type CoverDownloadResult,
  type CoverTarget,
} from './download-cover';
import { fetchWorkDetails, type WorkDetails } from './fetch-description';

export interface OpenLibraryDownloader {
  downloadCover(target: CoverTarget, signal: AbortSignal): Promise<CoverDownloadResult>;
  fetchWorkDetails(work: string, signal: AbortSignal): Promise<WorkDetails>;
}

export function createOpenLibraryDownloader(
  base: Omit<CoverDeps, 'signal'> = {},
): OpenLibraryDownloader {
  return {
    downloadCover: (target, signal) => downloadCover(target, { ...base, signal }),
    fetchWorkDetails: (work, signal) => fetchWorkDetails(work, { ...base, signal }),
  };
}
