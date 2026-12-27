// The shops asked by ISBN (no Dart counterpart). Their answer is the picture itself. None of these
// addresses is an official service: each shop can be switched off in `ENABLED`.
import { canonicalIsbn } from '../../resources/open-library-ids';
import { OpenLibraryService } from '../../resources/open-library-service';
import type { DecodeImage } from '../open-library/decode-image';
import {
  downloadPicture,
  raceAbort,
  type CoverDownloadResult,
} from '../open-library/download-cover';
import { olFailure } from '../open-library/types';
import { checkedCover, sha256, type Digest } from './checked-cover';
import { SHOPS, type Shop, type ShopAnswer } from './types';

const ENABLED: Readonly<Record<Shop, boolean>> = {
  amazon: true,
  penguin: true,
  casadellibro: true,
};

const HOSTS: Readonly<Record<Shop, string>> = {
  amazon: 'https://m.media-amazon.com',
  penguin: 'https://images.penguinrandomhouse.com',
  casadellibro: 'https://imagessl3.casadellibro.com',
};

export const SHOP_TIMEOUT_MS = 12_000;
/** A cover the app takes by itself is at least this wide. */
export const MIN_AUTOMATIC_WIDTH = 150;
/** A number no book has: Penguin answers it with its "no cover" picture, whatever that is now. */
const NO_BOOK = '9789999999991';
/** A question about it that failed is not repeated for this long. */
export const PENGUIN_RETRY_MS = 5 * 60_000;

export interface ShopDeps {
  signal?: AbortSignal;
  fetch?: typeof fetch;
  decode?: DecodeImage;
  digest?: Digest;
  /** Asked before every request to a shop; false stops them. */
  allowed?: () => boolean;
}

/** The shops that can be asked about this ISBN. */
export function shopsFor(isbn: string | null): Shop[] {
  const isbn13 = canonicalIsbn(isbn);
  if (isbn13 === null) return [];
  // Amazon's pictures go by ISBN-10, which a 979 number has none of.
  return SHOPS.filter((shop) => ENABLED[shop] && (shop !== 'amazon' || isbn13.startsWith('978')));
}

/** Of a 978 number. */
function isbn10Of(isbn13: string): string {
  const body = isbn13.slice(3, 12);
  const sum = [...body].reduce((total, digit, i) => total + Number(digit) * (10 - i), 0);
  const check = (11 - (sum % 11)) % 11;
  return body + (check === 10 ? 'X' : String(check));
}

/** Built from checked digits only. */
function addressOf(shop: Shop, isbn13: string): string {
  switch (shop) {
    case 'amazon':
      return `${HOSTS.amazon}/images/P/${isbn10Of(isbn13)}.01._SCLZZZZZZZ_.jpg`;
    case 'penguin':
      return `${HOSTS.penguin}/cover/${isbn13}`;
    case 'casadellibro':
      return `${HOSTS.casadellibro}/a/l/s7/${isbn13.slice(-2)}/${isbn13}.webp`;
  }
}

const serviceFor = (deps: ShopDeps) =>
  new OpenLibraryService({
    ...(deps.fetch ? { fetch: deps.fetch } : {}),
    timeoutMs: SHOP_TIMEOUT_MS,
  });

/** What Penguin shows for no book: null hash when it then answers "not found". */
let penguinNone: { hash: string | null } | null = null;
let asking: Promise<'answered' | 'given-up'> | null = null;
let failedAt: number | null = null;

/** For tests: as in a new session. */
export function forgetPenguinAnswer(): void {
  penguinNone = null;
  asking = null;
  failedAt = null;
}

async function question(deps: ShopDeps): Promise<'answered' | 'given-up'> {
  const response = await serviceFor(deps).tryGetCoverImage(
    addressOf('penguin', NO_BOOK),
    deps.signal ? { signal: deps.signal } : {},
    HOSTS.penguin,
  );
  if (!response.ok && response.reason === 'aborted') return 'given-up';
  if (response.ok && response.value.contentType?.startsWith('image/'))
    penguinNone = { hash: await (deps.digest ?? sha256)(response.value.bytes) };
  else if (!response.ok && response.reason === 'not-found') penguinNone = { hash: null };
  else failedAt = Date.now();
  return 'answered';
}

/**
 * Asked once in a session. After a failure it is not asked again for 5 minutes: an automatic run
 * would repeat it for every book, and a moment offline must not switch Penguin off for the day.
 * Null when it could not be learned.
 */
async function penguinsNoCover(deps: ShopDeps): Promise<{ hash: string | null } | null> {
  // One question at a time: another search waits for it, and asks itself only if it was given up.
  while (penguinNone === null && asking !== null) {
    if ((await raceAbort(asking, deps.signal)) === 'answered') return penguinNone;
  }
  if (penguinNone !== null || deps.signal?.aborted || deps.allowed?.() === false)
    return penguinNone;
  if (failedAt !== null && Date.now() - failedAt < PENGUIN_RETRY_MS) return null;
  const mine = question(deps);
  asking = mine;
  try {
    await mine;
  } finally {
    if (asking === mine) asking = null;
  }
  return penguinNone;
}

async function askShop(shop: Shop, isbn13: string, deps: ShopDeps): Promise<ShopAnswer> {
  if (deps.signal?.aborted || deps.allowed?.() === false) return olFailure('aborted');
  try {
    const result = await downloadPicture(addressOf(shop, isbn13), HOSTS[shop], {
      service: serviceFor(deps),
      ...(deps.signal ? { signal: deps.signal } : {}),
      ...(deps.decode ? { decode: deps.decode } : {}),
    });
    if (result.kind !== 'found') return result;
    const cover = await checkedCover(result, deps.digest ? { digest: deps.digest } : {});
    if (cover === null) return { kind: 'not-found' };
    if (shop !== 'penguin') return { kind: 'found', cover, sure: true };
    const none = await penguinsNoCover(deps);
    if (deps.signal?.aborted) return olFailure('aborted');
    if (none !== null && none.hash === (await (deps.digest ?? sha256)(cover.bytes)))
      return { kind: 'not-found' };
    return { kind: 'found', cover, sure: none !== null };
  } catch (e) {
    if (deps.signal?.aborted) return olFailure('aborted');
    console.warn(`Cover of ${shop} not read`, e);
    return olFailure('bad-data');
  }
}

/** Every shop of `shopsFor` (or of `shops` among them), in the order their answers come. */
export async function* shopCovers(
  isbn: string,
  deps: ShopDeps & { shops?: readonly Shop[] } = {},
): AsyncGenerator<{ source: Shop; result: ShopAnswer }> {
  const isbn13 = canonicalIsbn(isbn);
  if (isbn13 === null) return;
  const pending = new Map(
    shopsFor(isbn13)
      .filter((shop) => deps.shops?.includes(shop) ?? true)
      .map((source) => [
        source,
        askShop(source, isbn13, deps).then((result) => ({ source, result })),
      ]),
  );
  while (pending.size > 0) {
    const answer = await Promise.race(pending.values());
    pending.delete(answer.source);
    yield answer;
  }
}

/**
 * For "Download missing covers": the shops one after the other, the first good cover. A shop that
 * fails has none.
 */
export async function firstShopCover(
  isbn: string,
  deps: ShopDeps = {},
): Promise<CoverDownloadResult> {
  const isbn13 = canonicalIsbn(isbn);
  for (const shop of shopsFor(isbn13)) {
    if (deps.signal?.aborted || deps.allowed?.() === false) break;
    const answer = await askShop(shop, isbn13!, deps);
    if (answer.kind === 'found' && answer.sure && answer.cover.width >= MIN_AUTOMATIC_WIDTH)
      return { kind: 'found', ...answer.cover };
  }
  return deps.signal?.aborted ? olFailure('aborted') : { kind: 'not-found' };
}
