// What the reader decides about the covers online: the switch, the answers to "these differ", and
// deleting them there. Each counts only for exactly what was shown. No Dart counterpart.
import { withLibraryLock, type Library } from '../../../core/helpers/backup/backup-general';
import type { Caller } from '../sync-api';
import { readHead } from '../sync-api';
import { readSyncState } from '../sync-state';
import { clearCovers, type CoversRefusal } from './covers-api';
import { switchOffStatements } from './covers-round';
import {
  forgetAgreedStatement,
  noteStatement,
  readCoversHere,
  readCoversState,
  unsettledStatement,
  writeCoversStateStatement,
} from './covers-state';

/** The start of syncing, and whose it is, that the reader was shown. */
export interface CoversConsent {
  link: string;
  account: string;
}

/** A book whose picture here is another than the one online. */
export interface CoverPair {
  readonly id: number;
  readonly uuid: string;
  readonly title: string;
  /** The picture here. */
  readonly token: string;
  /** The one online. */
  readonly rev: number;
  /** Of the covers online altogether. */
  readonly epoch: number;
}

/** False: it is not that library, account or time any more. */
export function switchCoversOn(
  { db }: Library,
  { link, account }: CoversConsent,
  epoch: number,
): Promise<boolean> {
  return withLibraryLock(async () => {
    const sync = await readSyncState(db);
    if (sync?.link !== link || sync.account !== account) return false;
    const before = await readCoversState(db);
    const isSame =
      before?.link === link && before.account === account && before.epoch === epoch ? before : null;
    await db.batch([
      writeCoversStateStatement({
        link,
        account,
        epoch,
        isOn: true,
        rev: before?.rev ?? 0,
        coversRev: -1,
        changes: before?.changes ?? 0,
        settled: -1,
        offWhy: null,
        clearing: isSame?.clearing ?? null,
      }),
      // Other covers online: all of them are compared anew, and those of here sent.
      ...(isSame ? [] : [forgetAgreedStatement]),
    ]);
    return true;
  });
}

/** Everything stays, here and online. */
export const switchCoversOff = ({ db }: Library): Promise<void> =>
  withLibraryLock(async () => {
    const state = await readCoversState(db);
    if (state?.isOn)
      await db.batch([writeCoversStateStatement({ ...state, isOn: false, offWhy: null })]);
  });

export type PairAnswer = 'use-online' | 'use-mine' | 'left';

/** How many of them it counts for: a pair of which either side has changed is asked anew. */
export function answerPairs(
  { db }: Library,
  { link, account }: CoversConsent,
  pairs: readonly CoverPair[],
  answer: PairAnswer,
): Promise<number> {
  return withLibraryLock(async () => {
    const state = await readCoversState(db);
    if (!state?.isOn || state.link !== link || state.account !== account) return 0;
    const now = new Map(
      (
        await readCoversHere(
          db,
          pairs.map(({ id }) => id),
        )
      ).map((x) => [x.id, x]),
    );
    const still = pairs.filter(({ id, uuid, token, rev, epoch }) => {
      const here = now.get(id);
      const isAsked = here?.note?.kind === 'question' || here?.note?.kind === 'left';
      return (
        isAsked &&
        here.note?.rev === rev &&
        here.uuid === uuid &&
        here.token === token &&
        epoch === state.epoch
      );
    });
    if (still.length === 0) return 0;
    await db.batch([
      ...still.map(({ id, token, rev }) => noteStatement(id, answer, token, rev)),
      // To leave them needs nothing from anybody.
      ...(answer === 'left' ? [] : [unsettledStatement]),
    ]);
    return still.length;
  });
}

/**
 * The covers online are deleted for all devices, which keep theirs; every switch goes off. `old-epoch`:
 * that was done already, and what is there now somebody has sent since: the reader is asked again.
 */
export async function deleteCoversOnline(
  { db }: Library,
  consent: CoversConsent,
  signal: AbortSignal,
): Promise<{ kind: 'done' } | { kind: 'outdated' } | CoversRefusal> {
  const sync = await readSyncState(db);
  if (sync?.link !== consent.link || sync.account !== consent.account || sync.device === null)
    return { kind: 'outdated' };
  const caller: Caller = { accountId: sync.account, device: sync.device, signal };
  // The press before, whose answer never came, is asked for once more by its name.
  let clearing = await withLibraryLock(async () => {
    const state = await readCoversState(db);
    return state?.link === sync.link ? state.clearing : null;
  });
  if (!clearing) {
    const head = await readHead(caller);
    if (head.kind !== 'ok') return head;
    if (!head.known) return { kind: 'unknown-device' };
    const { covers } = head;
    if (!covers) return { kind: 'not-possible' };
    clearing = { id: crypto.randomUUID(), epoch: covers.epoch };
  }
  const { id, epoch } = clearing;
  /** The switch goes off with it: nothing is sent while nobody knows whether it was done. */
  const keep = (next: typeof clearing | null) =>
    withLibraryLock(async () => {
      if ((await readSyncState(db))?.link !== sync.link) return false;
      const state = await readCoversState(db);
      const isMine = state?.link === sync.link && state.account === sync.account;
      await db.batch(
        switchOffStatements({
          ...(isMine
            ? state
            : {
                link: sync.link,
                account: sync.account,
                epoch,
                coversRev: -1,
                changes: 0,
                settled: -1,
              }),
          rev: state?.rev ?? 0,
          isOn: false,
          offWhy: 'deleted',
          clearing: next,
        }),
      );
      return true;
    });
  if (!(await keep(clearing))) return { kind: 'outdated' };
  const answer = await clearCovers(caller, epoch, id);
  if (answer.kind === 'ok' || answer.kind === 'old-epoch') await keep(null);
  return answer.kind === 'ok' ? { kind: 'done' } : answer;
}
