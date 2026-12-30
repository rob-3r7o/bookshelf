// How much the covers may move on this device (plans/sync/covers-stored.md): by itself 10 MB a day, both
// ways and what was tried in vain together; nothing at all before midnight (UTC) once the server has
// said that it is enough; and ever longer waits while devices get in each other's way. For all tabs,
// so it is kept in the browser. No Dart counterpart.
import type { CoversRoom } from '../../../../server/sync-protocol';
import { readRecord } from '../../persist';

export const COVERS_KEY = 'bookshelf:covers:v1';
export const BYTES_BY_ITSELF = 10_000_000;
/** The account has 40 for all its devices; the reader's own are not to be used up by this. */
export const LISTS_BY_ITSELF = 15;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const AGAIN = [MINUTE, 5 * MINUTE, 15 * MINUTE, 60 * MINUTE] as const;
const dayOf = (at: number) => Math.floor(at / DAY);

interface Kept {
  /** What follows is of this account. */
  account: string;
  /** What moved by itself on this day (UTC). */
  day: number;
  bytes: number;
  lists: number;
  /** The day on which the server had enough. */
  stopped?: number | undefined;
  /** The day on which what is left is more than may still move by itself. */
  rested?: number | undefined;
  /** Nothing before this time (ms); after so many rounds in a row that did not get to an end. */
  next?: number | undefined;
  fails?: number | undefined;
  /** As the last round left it. */
  found?: CoversFound | undefined;
}

/** What the screens say beside the switch. */
export interface CoversFound {
  /** Still to move. */
  readonly left: { readonly count: number; readonly bytes: number };
  /** Used online. */
  readonly room: CoversRoom;
}

export class CoversLimits {
  /** Where the browser keeps nothing: by itself nothing moves, and this is known until the app is closed. */
  private unkept: Kept | null = null;

  constructor(
    private readonly account: string,
    private readonly now: () => number,
  ) {}

  private read(): Kept {
    const today = dayOf(this.now());
    const kept = this.unkept ?? (readRecord(COVERS_KEY) as unknown as Kept | null);
    const isMine = kept?.account === this.account;
    const isToday = isMine && kept.day === today;
    // Further away than any wait: the clock was wrong then.
    const next =
      isMine && kept.next !== undefined && kept.next - this.now() <= DAY ? kept.next : undefined;
    return {
      account: this.account,
      day: today,
      bytes: isToday ? kept.bytes : 0,
      lists: isToday ? kept.lists : 0,
      stopped: isMine && kept.stopped === today ? today : undefined,
      rested: isToday ? kept.rested : undefined,
      next,
      fails: isMine ? kept.fails : undefined,
      found: isMine ? kept.found : undefined,
    };
  }

  get found(): CoversFound | null {
    return this.read().found ?? null;
  }
  /** Null: the covers online are not there any more. */
  keepFound(found: CoversFound | null): void {
    this.keep({ ...this.read(), found: found ?? undefined });
  }

  private keep(kept: Kept): boolean {
    try {
      localStorage.setItem(COVERS_KEY, JSON.stringify(kept));
      this.unkept = null;
      return true;
    } catch {
      this.unkept = kept;
      return false;
    }
  }

  /** The server has said that it is enough for today: nobody asks it any more. */
  get isStopped(): boolean {
    return this.read().stopped !== undefined;
  }
  stopForToday(): void {
    this.keep({ ...this.read(), stopped: dayOf(this.now()), next: undefined, fails: undefined });
  }

  /** By itself nothing more today; the reader can still ask for it. */
  get isResting(): boolean {
    return this.read().rested !== undefined;
  }
  restForToday(): void {
    this.keep({ ...this.read(), rested: dayOf(this.now()) });
  }

  get bytesLeft(): number {
    return Math.max(0, BYTES_BY_ITSELF - this.read().bytes);
  }
  /** Before they move. False: not by itself. */
  takeBytes(bytes: number): boolean {
    const kept = this.read();
    return bytes <= this.bytesLeft && this.keep({ ...kept, bytes: kept.bytes + bytes });
  }
  /** Before the list is asked for. */
  takeList(): boolean {
    const kept = this.read();
    return kept.lists < LISTS_BY_ITSELF && this.keep({ ...kept, lists: kept.lists + 1 });
  }

  /** Not before this time (ms); 0: at once. */
  get next(): number {
    return this.read().next ?? 0;
  }
  wait(): void {
    const kept = this.read();
    const fails = (kept.fails ?? 0) + 1;
    const next = this.now() + AGAIN[Math.min(fails, AGAIN.length) - 1]!;
    this.keep({ ...kept, fails, next });
  }
  /** One got to its end. */
  endWaiting(): void {
    const kept = this.read();
    if (kept.fails !== undefined || kept.next !== undefined)
      this.keep({ ...kept, fails: undefined, next: undefined });
  }
}
/** The next midnight (UTC). */
export const midnightAfter = (at: number) => (dayOf(at) + 1) * DAY;
