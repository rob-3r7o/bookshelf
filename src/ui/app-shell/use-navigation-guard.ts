// The router asks only one blocker, the last one registered: with two on a page (unsaved changes in
// the book form and the scanner's history entry) the other is silently ignored. Here all of them
// share one blocker. The one that joined last is asked first, so a dialog comes before its page.
import { useContext, useEffect, useRef, useState } from 'react';
import {
  IDLE_BLOCKER,
  UNSAFE_DataRouterContext,
  type Blocker,
  type BlockerFunction,
  type DataRouter,
} from 'react-router';

interface Guard {
  blocks: BlockerFunction;
  show(blocker: Blocker): void;
}
interface Guards {
  /** The last to join comes first. */
  list: Guard[];
  /** The guard that stopped the last navigation: only it sees the blocker's state. */
  stoppedBy: Guard | null;
  unsubscribe(): void;
}

const KEY = 'bookshelf';
const guardsOf = new WeakMap<DataRouter, Guards>();

function join(router: DataRouter, guard: Guard): () => void {
  let guards = guardsOf.get(router);
  if (!guards) {
    const made: Guards = {
      list: [],
      stoppedBy: null,
      unsubscribe: router.subscribe((state) => {
        made.stoppedBy?.show(state.blockers.get(KEY) ?? IDLE_BLOCKER);
      }),
    };
    guards = made;
    guardsOf.set(router, made);
    router.getBlocker(KEY, (args) => {
      const by = made.list.find((g) => g.blocks(args)) ?? null;
      if (by !== made.stoppedBy) made.stoppedBy?.show(IDLE_BLOCKER);
      made.stoppedBy = by;
      return by !== null;
    });
  }
  const { list } = guards;
  list.unshift(guard);
  return () => {
    list.splice(list.indexOf(guard), 1);
    if (guards.stoppedBy === guard) guards.stoppedBy = null;
    if (list.length > 0) return;
    guards.unsubscribe();
    router.deleteBlocker(KEY);
    guardsOf.delete(router);
  };
}

/** `useBlocker`, for any number of users on one page. Needs a data router. */
export function useNavigationGuard(blocks: BlockerFunction): Blocker {
  const router = useContext(UNSAFE_DataRouterContext)?.router;
  const [blocker, show] = useState<Blocker>(IDLE_BLOCKER);
  const latest = useRef(blocks);
  useEffect(() => {
    latest.current = blocks;
  });
  useEffect(
    () => router && join(router, { blocks: (args) => latest.current(args), show }),
    [router],
  );
  return blocker;
}
