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
  /** What moved by itself on this day (UTC), whatever the account: the device pays for all of it. */
  day: number;
  bytes: number;
  lists: number;
  /** Nothing more on that day by itself: the rest is more than may move, or has no room here. */
  rested?: 'device' | 'space' | undefined;
  /** Of the account that was asked last. */
  of?: KeptOf | undefined;
}
interface KeptOf {
  account: string;
  /** The day on which the server had enough. */
  stopped?: number | undefined;
  /** Nothing before this time (ms); after so many rounds in a row that did not get to an end. */
  next?: number | undefined;
  fails?: number | undefined;
  /** As the last round left it. */
  found?: CoversFound | undefined;
  /** Of the covers online that this was about. */
  epoch?: number | undefined;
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

  constructor(private readonly now: () => number) {}

  private read(): Kept {
    const today = dayOf(this.now());
    const kept = this.unkept ?? (readRecord(COVERS_KEY) as unknown as Kept | null);
    return kept?.day === today ? kept : { day: today, bytes: 0, lists: 0, of: kept?.of };
  }
  private readOf(account: string): KeptOf {
    const { of } = this.read();
    if (of?.account !== account) return { account };
    // Further away than any wait: the clock was wrong then.
    const isWrong = of.next !== undefined && of.next - this.now() > DAY;
    return isWrong ? { ...of, next: undefined } : of;
  }

  private keep(change: Partial<Kept>): boolean {
    const kept = { ...this.read(), ...change };
    try {
      localStorage.setItem(COVERS_KEY, JSON.stringify(kept));
      this.unkept = null;
      return true;
    } catch {
      this.unkept = kept;
      return false;
    }
  }
  private keepOf(account: string, change: Partial<KeptOf>) {
    this.keep({ of: { ...this.readOf(account), ...change } });
  }

  /** The server has said that it is enough for today: nobody asks it any more. */
  isStopped = (account: string): boolean => this.readOf(account).stopped === dayOf(this.now());
  stopForToday(account: string): void {
    this.keepOf(account, { stopped: dayOf(this.now()), next: undefined, fails: undefined });
  }

  /** By itself nothing more today; the reader can still ask for it. */
  get rested(): 'device' | 'space' | null {
    return this.read().rested ?? null;
  }
  restForToday(why: 'device' | 'space'): void {
    this.keep({ rested: why });
  }

  get bytesLeft(): number {
    return Math.max(0, BYTES_BY_ITSELF - this.read().bytes);
  }
  /** Before they move, with the lock of the round. False: not by itself. */
  takeBytes(bytes: number): boolean {
    return bytes <= this.bytesLeft && this.keep({ bytes: this.read().bytes + bytes });
  }
  /** They have moved, though nobody knew before. */
  chargeBytes(bytes: number): void {
    this.keep({ bytes: this.read().bytes + bytes });
  }
  /** Before the list is asked for, with the lock of the round. */
  takeList(): boolean {
    const { lists } = this.read();
    return lists < LISTS_BY_ITSELF && this.keep({ lists: lists + 1 });
  }

  /** Not before this time (ms); 0: at once. */
  next = (account: string): number => this.readOf(account).next ?? 0;
  wait(account: string): void {
    const fails = (this.readOf(account).fails ?? 0) + 1;
    const next = this.now() + AGAIN[Math.min(fails, AGAIN.length) - 1]!;
    this.keepOf(account, { fails, next });
  }
  /** One got to its end. */
  endWaiting(account: string): void {
    const { fails, next } = this.readOf(account);
    if (fails !== undefined || next !== undefined)
      this.keepOf(account, { fails: undefined, next: undefined });
  }

  found = (account: string): CoversFound | null => this.readOf(account).found ?? null;
  /** Null: the covers online are not there any more. */
  keepFound(account: string, found: CoversFound | null, epoch?: number): void {
    this.keepOf(account, { found: found ?? undefined, epoch });
  }
  /** Null: not known, as after somebody has deleted them, which begins another epoch. */
  onlineTotal(account: string, epoch: number | null): number | null {
    const of = this.readOf(account);
    return of.found && of.epoch === epoch ? of.found.room.count : null;
  }
}
/** The next midnight (UTC). */
export const midnightAfter = (at: number) => (dayOf(at) + 1) * DAY;
