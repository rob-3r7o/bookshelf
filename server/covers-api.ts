// Everything under /api/sync/covers: the pictures beside the copies of the library. Its errors have
// names of their own, so that nothing of this is ever taken for an answer about the books.
import { isUuid, MAX_BUNDLE_BYTES, readBundle } from './cover-bundle.ts';
import { bytesOf, header, NAME, numberIn } from './sync-api.ts';
import { MAX_BUNDLE_COVERS, type CoversRefused, type LibraryApi } from './sync-protocol.ts';

/** What is asked for, as far as it can be seen without its body. */
export type CoversQuestion = { account: string; epoch: number } & (
  | { what: 'list' }
  | { what: 'fetch' }
  | { what: 'put'; device: string; listRev: number }
  | { what: 'clear'; device: string; id: string }
);
interface Refusal {
  status: number;
  error: string;
}

const PATH = '/api/sync/covers';
/** Forty names of 36 letters, as JSON. */
const MAX_FETCH_BODY = 2000;

export const isAboutCovers = ({ pathname }: URL) =>
  pathname === PATH || pathname.startsWith(`${PATH}/`);

/** Before anybody is asked, also whose session it is: what cannot be right costs next to nothing. */
export function coversQuestion(
  request: Request,
  url: URL,
  origin: string,
): CoversQuestion | Refusal {
  const refuse = (status: number, error: string): Refusal => ({ status, error });
  const route = `${request.method} ${url.pathname}`;
  const sent = {
    [`GET ${PATH}`]: { type: null, most: 0 },
    [`POST ${PATH}/fetch`]: { type: 'application/json', most: MAX_FETCH_BODY },
    [`PUT ${PATH}`]: { type: 'application/octet-stream', most: MAX_BUNDLE_BYTES },
    [`POST ${PATH}/clear`]: { type: null, most: 0 },
  }[route];
  if (!sent) return refuse(404, 'not-found');
  if (request.method !== 'GET' && request.headers.get('Origin') !== origin)
    return refuse(403, 'origin');
  const account = header(request, 'Account');
  if (!NAME.test(account)) return refuse(400, 'account');
  const device = header(request, 'Device');
  if (!NAME.test(device)) return refuse(400, 'device');
  const epoch = numberIn(request, 'Covers-Epoch');
  if (epoch === null) return refuse(400, 'epoch');
  if (sent.type !== null && request.headers.get('Content-Type') !== sent.type)
    return refuse(415, 'type');
  if (Number(request.headers.get('Content-Length') ?? 0) > sent.most) return refuse(413, 'too-big');
  switch (route) {
    case `GET ${PATH}`:
      return { what: 'list', account, epoch };
    case `POST ${PATH}/fetch`:
      return { what: 'fetch', account, epoch };
    case `PUT ${PATH}`: {
      const listRev = numberIn(request, 'Covers-Rev');
      return listRev === null
        ? refuse(400, 'covers-rev')
        : { what: 'put', account, device, epoch, listRev };
    }
    default: {
      const id = header(request, 'Op');
      return NAME.test(id) ? { what: 'clear', account, device, epoch, id } : refuse(400, 'op');
    }
  }
}

export async function coversAnswer(
  request: Request,
  question: CoversQuestion,
  site: {
    accountId: string | null;
    covers: boolean;
    libraryOf: (accountId: string) => LibraryApi;
    json: (status: number, body: unknown) => Response;
  },
): Promise<Response> {
  const { json, accountId } = site;
  if (accountId === null) return json(401, { error: 'signed-out' });
  if (question.account !== accountId) return json(409, { error: 'another-account' });
  if (!site.covers) return json(403, { error: 'no-covers' });
  const { epoch } = question;
  const refused = (answer: CoversRefused) => {
    switch (answer.result) {
      case 'closed':
        return json(401, { error: 'signed-out' });
      case 'old-epoch':
        return json(409, {
          error: 'old-epoch',
          epoch: answer.epoch,
          coversRev: answer.coversRev,
        });
      case 'limit':
        return json(429, { error: 'covers-limit', what: answer.what });
    }
  };
  switch (question.what) {
    case 'list': {
      const answer = await site.libraryOf(accountId).covers(epoch);
      if (answer.result !== 'ok') return refused(answer);
      const { coversRev, room, covers } = answer;
      return json(200, { accountId, epoch, coversRev, room, covers });
    }
    case 'fetch': {
      const uuids = await uuidsOf(request);
      if (!Array.isArray(uuids)) return json(uuids.status, { error: uuids.error });
      const answer = await site.libraryOf(accountId).fetchCovers(epoch, uuids);
      if (answer.result !== 'ok') return refused(answer);
      return new Response(answer.bundle, {
        headers: {
          'Content-Type': 'application/octet-stream',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
          'X-Bookshelf-Account': accountId,
          'X-Bookshelf-Covers-Epoch': String(answer.epoch),
          'X-Bookshelf-Covers-Rev': String(answer.coversRev),
        },
      });
    }
    case 'put': {
      const bundle = await bytesOf(request, MAX_BUNDLE_BYTES);
      if (bundle === 'too-big') return json(413, { error: 'too-big' });
      if (!readBundle(new Uint8Array(bundle))?.length) return json(400, { error: 'bundle' });
      const { device, listRev } = question;
      const answer = await site.libraryOf(accountId).putCovers({ device, epoch, listRev }, bundle);
      if (answer.result === 'digest') return json(400, { error: 'digest' });
      if (answer.result === 'unknown-device') return json(409, { error: answer.result });
      if (answer.result === 'old-list')
        return json(409, { error: 'old-list', epoch: answer.epoch, coversRev: answer.coversRev });
      if (answer.result !== 'ok') return refused(answer);
      const { coversRev, room, covers } = answer;
      return json(200, { accountId, epoch, coversRev, room, covers });
    }
    case 'clear': {
      const answer = await site
        .libraryOf(accountId)
        .clearCovers(question.device, epoch, question.id);
      if (answer.result === 'unknown-device') return json(409, { error: answer.result });
      if (answer.result !== 'ok') return refused(answer);
      return json(200, { accountId, epoch: answer.epoch });
    }
  }
}

async function uuidsOf(request: Request): Promise<string[] | Refusal> {
  const bytes = await bytesOf(request, MAX_FETCH_BODY);
  if (bytes === 'too-big') return { status: 413, error: 'too-big' };
  const wrong = { status: 400, error: 'uuids' };
  try {
    const { uuids } = JSON.parse(new TextDecoder().decode(bytes)) as { uuids?: unknown };
    if (!Array.isArray(uuids) || uuids.length === 0 || uuids.length > MAX_BUNDLE_COVERS)
      return wrong;
    return uuids.every(isUuid) && new Set(uuids).size === uuids.length ? uuids : wrong;
  } catch {
    return wrong;
  }
}
