// What the reader decides about the covers online: the switch, the answers to "these differ", and
// deleting them there. Each counts only for exactly what was shown (`Identity`): another account,
// library or time than that is asked anew. No Dart counterpart.
import { withLibraryLock, type Library } from '../../../core/helpers/backup/backup-general';
import { clearCovers, type CoversRefusal } from './covers-api';
import {
  changedStatement,
  forgetNoteStatement,
  leastRevStatement,
  isStill,
  newEpochStatements,
  noteStatement,
  readCoversHere,
  readCoversState,
  readNow,
  writeCoversStateStatement,
  type CoversState,
  type Identity,
} from './covers-state';

/** A book whose picture here is another than the one online. */
export interface CoverPair {
  readonly id: number;
  readonly uuid: string;
  readonly title: string;
  /** The picture here. */
  readonly token: string;
  /** The one online. */
  readonly rev: number;
  readonly shown: Identity;
}

/** Nothing was gone through yet. */
const ANEW = { coversRev: -1, settled: -1, leastRev: 0 };
/** A state that begins with this. */
const newState = ({ link, account }: Identity, epoch: number): CoversState => ({
  ...{ link, account, epoch, isOn: false, rev: 0, changes: 0, ...ANEW },
  ...{ offWhy: null, clearing: null },
});

/** `online`: the epoch that the server has just named. False: the reader is to be asked anew. */
export function switchCoversOn({ db }: Library, shown: Identity, online: number): Promise<boolean> {
  return withLibraryLock(async () => {
    const now = await readNow(db);
    if (shown.epoch !== online || !isStill(shown, now?.identity)) return false;
    const state = now!.state ?? newState(shown, online);
    await db.batch([
      // All is compared anew.
      writeCoversStateStatement({ ...state, isOn: true, offWhy: null, clearing: null, ...ANEW }),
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

/** The server has named this epoch: when it is a newer one, somebody has deleted the covers online. */
export const learnEpoch = (
  { db }: Library,
  { link, account }: Pick<Identity, 'link' | 'account'>,
  epoch: number,
): Promise<void> =>
  withLibraryLock(async () => {
    const state = await readCoversState(db);
    if (state?.link !== link || state.account !== account) return;
    const statements = newEpochStatements(state, epoch);
    if (statements.length > 0) await db.batch(statements);
  });

/**
 * Online there is another picture than in these questions, `rev` is the newest: they are taken back, for
 * a round to compare. One that is running may have read its list before that: it begins anew.
 */
export const forgetPairs = (
  { db }: Library,
  pairs: readonly CoverPair[],
  rev: number,
): Promise<void> =>
  withLibraryLock(async () => {
    const identity = (await readNow(db))?.identity;
    if (!pairs.some(({ shown }) => isStill(shown, identity))) return;
    const books = new Map(
      (
        await readCoversHere(
          db,
          pairs.map(({ id }) => id),
        )
      ).map((here) => [here.id, here]),
    );
    const still = pairs.filter(
      ({ id, uuid, rev, shown }) =>
        isStill(shown, identity) &&
        books.get(id)?.uuid === uuid &&
        books.get(id)?.note?.rev === rev,
    );
    await db.batch([...still.map(({ id }) => forgetNoteStatement(id)), leastRevStatement(rev)]);
  });

export type PairAnswer = 'use-online' | 'use-mine' | 'left';

/** How many of them it counts for: a pair of which either side has changed is asked anew. */
export function answerPairs(
  { db }: Library,
  pairs: readonly CoverPair[],
  answer: PairAnswer,
): Promise<number> {
  return withLibraryLock(async () => {
    const now = await readNow(db);
    if (!now?.state?.isOn) return 0;
    const ids = pairs.map(({ id }) => id);
    const books = new Map((await readCoversHere(db, ids)).map((here) => [here.id, here]));
    const still = pairs.filter(({ id, uuid, token, rev, shown }) => {
      const here = books.get(id);
      const isAsked = here?.note?.kind === 'question' || here?.note?.kind === 'left';
      return (
        isStill(shown, now.identity) &&
        isAsked &&
        here.note?.rev === rev &&
        here.uuid === uuid &&
        here.token === token
      );
    });
    if (still.length === 0) return 0;
    await db.batch([
      ...still.map(({ id, token, rev }) => noteStatement(id, answer, token, rev)),
      // To leave them needs nothing from anybody.
      ...(answer === 'left' ? [] : [changedStatement]),
    ]);
    return still.length;
  });
}

/**
 * The covers online are deleted for all devices, which keep theirs; every switch goes off. `outdated`:
 * that was done already, and what is there now somebody has sent since: the reader is asked again.
 */
export async function deleteCoversOnline(
  { db }: Library,
  shown: Identity,
  signal: AbortSignal,
): Promise<{ kind: 'done' } | { kind: 'outdated' } | CoversRefusal> {
  const { epoch, account, link } = shown;
  // The switch goes off first: nothing is sent while nobody knows whether it was done.
  const prepared = await withLibraryLock(async () => {
    const now = await readNow(db);
    if (epoch === null || !isStill(shown, now?.identity) || now!.device === null) return null;
    const state = now!.state ?? newState(shown, epoch);
    // The press before, whose answer never came, is asked for once more by its name.
    const clearing = state.clearing ?? { id: crypto.randomUUID(), epoch };
    await db.batch([
      writeCoversStateStatement({ ...state, isOn: false, offWhy: 'deleted', clearing }),
    ]);
    return { id: clearing.id, device: now!.device };
  });
  if (!prepared || epoch === null) return { kind: 'outdated' };
  const { id, device } = prepared;
  const answer = await clearCovers({ accountId: account, device, signal }, epoch, id);
  if (answer.kind === 'ok' || answer.kind === 'old-epoch')
    await learnEpoch({ db } as Library, { link, account }, answer.epoch);
  if (answer.kind === 'ok') return { kind: 'done' };
  return answer.kind === 'old-epoch' ? { kind: 'outdated' } : answer;
}
