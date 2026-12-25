// Polite requests for the scripts that make the data files of Discover: one at a time, never closer
// together than agreed, and patient with whatever may pass. No Dart counterpart.
//
// Node runs the files of this folder as they are: only types that can be erased, imports with `.ts`,
// and nothing but `node:` modules, each other and src/model/discover.

/** Says what asks, but not who. */
const USER_AGENT = 'book-feed/1.0';

/** The pause before the second try; each further one is twice as long. */
const PAUSE_MS = 2_000;
const PAUSE_WHEN_THROTTLED_MS = 15_000;
/** A server that wants to be left alone for longer is not asked again at all. */
const LONGEST_PAUSE_MS = 5 * 60_000;
/** After so many failures in a row the server is down or does not want us: the rest is not tried. */
const GIVE_UP_AFTER = 5;

/** The time, and waiting: tests have their own. */
export interface Clock {
  /** Like `Date.now()`. */
  now(): number;
  sleep(ms: number): Promise<void>;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

export interface PoliteOptions {
  /** The least time from the start of one request to the start of the next. */
  everyMs: number;
  /** For one try, its body included: large files need more. Default 30 s. */
  timeoutMs?: number;
  /** How often one address is asked for at most. Default 5. */
  tries?: number;
  fetch?: typeof fetch;
  clock?: Clock;
  /** Gets a line for every try that failed. Default `console.log`. */
  log?: (line: string) => void;
}

export interface Ask {
  method?: string;
  headers?: Readonly<Record<string, string>>;
  body?: string;
}

/**
 * All of these wait for their turn. Null when there is nothing at the address (404, 410), which is
 * an answer; without a usable answer they reject with `RequestFailed`.
 */
export interface Polite {
  bytes(url: string, ask?: Ask): Promise<Uint8Array | null>;
  text(url: string, ask?: Ask): Promise<string | null>;
  /** Something else than JSON, such as the page of a server in trouble, is a failed try. */
  json(url: string, ask?: Ask): Promise<unknown>;
}

export class RequestFailed extends Error {
  /** Of the last answer; null when there was none, or it could not be read. */
  readonly status: number | null;

  constructor(message: string, status: number | null) {
    super(message);
    this.name = 'RequestFailed';
    this.status = status;
  }
}

/**
 * `passing`: it may be better after a pause. `refused`: this address will not work, others may.
 * `leave`: the server wants no more requests.
 */
interface Trouble {
  kind: 'passing' | 'refused' | 'leave';
  text: string;
  status: number | null;
  /** The pause before the second try. */
  pauseMs: number;
  /** The least the server asks for. */
  askedMs: number;
}

/** When the server says to come back, in ms from now; 0 when it says nothing. */
function retryAfter(answer: Response, now: number): number {
  const header = answer.headers.get('Retry-After')?.trim() ?? '';
  const ms = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - now;
  return Number.isNaN(ms) ? 0 : Math.max(0, ms);
}

function troubleOf(answer: Response, now: number): Trouble {
  const { status } = answer;
  const askedMs = retryAfter(answer, now);
  // Apple and Open Library also say 403 to those who ask too often.
  const throttled = status === 429 || status === 403;
  const passing = throttled || status === 408 || status >= 500;
  return {
    kind: !passing ? 'refused' : askedMs > LONGEST_PAUSE_MS ? 'leave' : 'passing',
    text: `status ${status}`,
    status,
    pauseMs: throttled ? PAUSE_WHEN_THROTTLED_MS : PAUSE_MS,
    askedMs,
  };
}

/** With the cause: fetch itself only says "fetch failed". */
function messageOf(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  return error.cause instanceof Error ? `${error.message}: ${error.cause.message}` : error.message;
}

/** One client for each server: the client keeps the distance, and knows when to give up. */
export function politeClient(options: PoliteOptions): Polite {
  const { everyMs, timeoutMs = 30_000, tries = 5, clock = systemClock } = options;
  const send = options.fetch ?? fetch;
  const log = options.log ?? console.log;
  let turn: Promise<unknown> = Promise.resolve();
  let lastStart = -Infinity;
  let failedInARow = 0;

  async function tryOnce<T>(
    url: string,
    ask: Ask,
    read: (answer: Response) => Promise<T>,
  ): Promise<{ value: T | null } | { trouble: Trouble }> {
    // Never more than the distance, even if the computer's clock was set back meanwhile.
    const wait = Math.min(everyMs, lastStart + everyMs - clock.now());
    if (wait > 0) await clock.sleep(wait);
    lastStart = clock.now();
    const abort = new AbortController();
    const timer = setTimeout(
      () => abort.abort(new Error(`no answer within ${timeoutMs / 1000} s`)),
      timeoutMs,
    );
    try {
      const answer = await send(url, {
        ...ask,
        headers: { 'User-Agent': USER_AGENT, ...ask.headers },
        signal: abort.signal,
      });
      if (answer.ok) return { value: await read(answer) };
      // Frees the connection for the next request; there is nothing in it to wait for.
      answer.body?.cancel().catch(() => undefined);
      if (answer.status === 404 || answer.status === 410) return { value: null };
      return { trouble: troubleOf(answer, clock.now()) };
    } catch (error) {
      const text = messageOf(error);
      return { trouble: { kind: 'passing', text, status: null, pauseMs: PAUSE_MS, askedMs: 0 } };
    } finally {
      clearTimeout(timer);
    }
  }

  async function patiently<T>(
    url: string,
    ask: Ask,
    read: (answer: Response) => Promise<T>,
  ): Promise<T | null> {
    if (failedInARow >= GIVE_UP_AFTER)
      throw new RequestFailed(`${url}: not tried, the server failed too often`, null);
    for (let n = 1; ; n++) {
      const outcome = await tryOnce(url, ask, read);
      if ('value' in outcome) {
        failedInARow = 0;
        return outcome.value;
      }
      const { kind, text, status, pauseMs, askedMs } = outcome.trouble;
      if (kind === 'passing' && n < tries) {
        const pause = Math.min(LONGEST_PAUSE_MS, Math.max(askedMs, pauseMs * 2 ** (n - 1)));
        log(`${url}: ${text}; again in ${Math.ceil(pause / 1000)} s`);
        await clock.sleep(pause);
        continue;
      }
      if (kind === 'refused') failedInARow = 0;
      // Still too many requests after all the pauses: that is about us, not about this address.
      else failedInARow = kind === 'leave' || status === 429 ? GIVE_UP_AFTER : failedInARow + 1;
      throw new RequestFailed(`${url}: ${text}${n > 1 ? `, ${n} tries` : ''}`, status);
    }
  }

  function inTurn<T>(url: string, ask: Ask, read: (answer: Response) => Promise<T>) {
    const mine = turn.then(() => patiently(url, ask, read));
    turn = mine.catch(() => undefined);
    return mine;
  }

  return {
    bytes: (url, ask = {}) =>
      inTurn(url, ask, async (answer) => new Uint8Array(await answer.arrayBuffer())),
    text: (url, ask = {}) => inTurn(url, ask, (answer) => answer.text()),
    json: (url, ask = {}) => inTurn(url, ask, (answer) => answer.json()),
  };
}
