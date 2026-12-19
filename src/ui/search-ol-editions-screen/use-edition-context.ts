// What the editions screen maps an edition with: the title, the authors and the year of the work
// (plans/phase-3.md decision 4, "Context for the mapping"). The search card passes them in the
// URL (`?title=&author=&year=`); on direct entry or reload with missing fields the screen fetches the
// work and its authors itself. A failed or missing fetch leaves the fields empty and never blocks
// choosing an edition.
import { useEffect, useRef } from 'react';
import { loadWorkContext, type WorkContext } from '../../logic/open-library/work-context';

export interface EditionContext {
  title: string;
  /** Author names joined with ", "; '' when unknown. */
  author: string;
  year: number | null;
}

/** How long choosing waits for a context that is still being fetched before it goes on without. */
export const CONTEXT_WAIT_MS = 3000;

const YEAR = /^-?\d{1,4}$/;

/** The year a `?year=` value names (the same shape the prefill accepts), else null. */
function yearOf(value: string | null): number | null {
  return value !== null && YEAR.test(value) && value !== '-0' ? Number(value) : null;
}

/**
 * `params` are the page's search parameters. Returns `resolve()`: the context to map with, after
 * waiting (briefly) for a fetch that is still running. The fetch starts when context is missing
 * from the URL and the device is online; coming back online starts the one that was held back.
 */
export function useEditionContext(
  work: string | null,
  params: URLSearchParams,
  online: boolean,
): { resolve: () => Promise<EditionContext> } {
  const urlTitle = params.get('title');
  const urlAuthor = params.get('author');
  const urlYear = yearOf(params.get('year'));
  const needsFetch = work !== null && (urlTitle === null || urlAuthor === null || urlYear === null);

  const fetched = useRef<{ work: string; context: WorkContext } | null>(null);
  const pending = useRef<Promise<unknown> | null>(null);
  // The work a fetch was started for: one attempt per work and visit, never an automatic retry.
  const attempted = useRef<string | null>(null);

  useEffect(() => {
    if (!needsFetch || !online || attempted.current === work) return;
    attempted.current = work;
    const abort = new AbortController();
    const run = loadWorkContext(work, { signal: abort.signal })
      .then((result) => {
        if (!abort.signal.aborted && result.kind === 'found') {
          fetched.current = { work, context: result.context };
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (pending.current === run) pending.current = null;
      });
    pending.current = run;
    return () => {
      abort.abort();
      // An aborted attempt (unmount, other work) does not count: the next visit asks again.
      if (attempted.current === work) attempted.current = null;
      if (pending.current === run) pending.current = null;
    };
  }, [needsFetch, online, work]);

  const resolve = async (): Promise<EditionContext> => {
    const waiting = pending.current;
    if (waiting !== null) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        waiting,
        new Promise<void>((done) => {
          timer = setTimeout(done, CONTEXT_WAIT_MS);
        }),
      ]);
      clearTimeout(timer);
    }
    const got = fetched.current?.work === work ? fetched.current.context : null;
    return {
      title: urlTitle ?? got?.title ?? '',
      author: urlAuthor ?? got?.author ?? '',
      year: urlYear ?? got?.year ?? null,
    };
  };

  return { resolve };
}
