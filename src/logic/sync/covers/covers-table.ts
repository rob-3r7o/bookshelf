// What is done with the cover of one book, here and online (plans/sync/covers-stored.md, "Device: ordered
// table, first match wins"). A picture is replaced only by one that the reader chose after it, or by
// the reader's answer; whatever else differs is asked. Pure: no database, no network.
import { COVER_ROW_BYTES, MAX_COVERS, MAX_COVERS_BYTES } from '../../../../server/sync-protocol';
import type { CoverRow, CoversRoom } from '../../../../server/sync-protocol';

/** Why a picture is not sent whatever happens. */
export type Flaw = 'too-big' | 'unsupported';

/**
 * Why a cover is left as it is, or what the reader answered. All count for one picture here and one
 * online. `question`: they differ, and nobody has said which it shall be. `left`: it shall stay so.
 * `unusable`: the one online cannot be shown here. `full`: no room online.
 */
export type NoteKind =
  'question' | 'left' | 'use-online' | 'use-mine' | 'unusable' | 'full' | 'removed' | Flaw;

export interface CoverHere {
  readonly id: number;
  /** Lower case, as online. */
  readonly uuid: string;
  readonly title: string;
  /** The picture here: generation/file. Null: there is none. */
  readonly token: string | null;
  /** Of exactly this picture. Null: not looked at yet. */
  readonly own: { digest: string; size: number; flaw: Flaw | null } | null;
  /** This picture was the same as the one with this rev online. */
  readonly agreed: { token: string; rev: number } | null;
  /** Sent, and its answer never came. */
  readonly sent: { token: string; digest: string } | null;
  /** The reader took the cover away in the form. */
  readonly removed: boolean;
  /** The reader chose exactly this picture in the form. */
  readonly chosen: boolean;
  /** Of this picture here; `rev`: of the one online (0: none). */
  readonly note: { kind: NoteKind; rev: number } | null;
}

export type Online = Omit<CoverRow, 'uuid'>;

export type Decision =
  | { do: 'nothing' }
  /** Its digest has to be known first. */
  | { do: 'look' }
  | { do: 'agree'; rev: number }
  /** `online`: exactly that one, or it is looked at again. */
  | { do: 'fetch'; online: Online }
  /** `replaces`: the rev of the row that it may take the place of (0: none). */
  | { do: 'send'; replaces: number }
  | { do: 'leave'; why: NoteKind };

const NOTHING = { do: 'nothing' } as const;

/** What was sent did arrive, though nobody said so: that much both sides have had. */
export const hasArrived = ({ sent }: CoverHere, online: Online | undefined): boolean =>
  sent !== null && sent.digest === online?.digest;

export function decide(here: CoverHere, online: Online | undefined): Decision {
  const { token, own, removed, chosen } = here;
  const rev = online?.rev ?? 0;
  const note = here.note?.rev === rev ? here.note.kind : null;
  if (token === null) {
    if (removed) return { do: 'leave', why: 'removed' };
    if (!online) return NOTHING;
    return note === 'unusable' ? { do: 'leave', why: note } : { do: 'fetch', online };
  }
  const agreed =
    online && here.sent && hasArrived(here, online) ? { token: here.sent.token, rev } : here.agreed;
  const isAsAgreed = agreed?.token === token;
  if (online && isAsAgreed && agreed.rev === rev) return NOTHING;
  if (own === null) return { do: 'look' };
  if (online?.digest === own.digest) return { do: 'agree', rev };
  if (own.flaw) return { do: 'leave', why: own.flaw };
  // Rows go only when all of them are deleted, and that begins a new epoch.
  if (!online) return { do: 'send', replaces: 0 };
  if (note === 'unusable') return { do: 'leave', why: note };
  if (isAsAgreed) return { do: 'fetch', online };
  if (chosen && agreed?.rev === rev) return { do: 'send', replaces: rev };
  if (note === 'use-online') return { do: 'fetch', online };
  if (note === 'use-mine') return { do: 'send', replaces: rev };
  return { do: 'leave', why: note === 'left' ? 'left' : 'question' };
}

/** What is used once a picture of `size` is there too; null: it does not go in. */
export function roomWith(
  { bytes, count }: CoversRoom,
  size: number,
  replaced: Online | undefined,
): CoversRoom | null {
  const next = {
    bytes: bytes + size + COVER_ROW_BYTES - (replaced ? replaced.size + COVER_ROW_BYTES : 0),
    count: count + (replaced ? 0 : 1),
  };
  return next.bytes <= MAX_COVERS_BYTES && next.count <= MAX_COVERS ? next : null;
}
