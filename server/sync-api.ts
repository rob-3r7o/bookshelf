// Everything under /api/sync/: the session says whose library it is, and each request names the
// account that the app believes it is signed in to. Another tab may have changed that.
import { type DirectoryApi } from './protocol.ts';
import {
  MAX_COPY_BYTES,
  type CopyInfo,
  type Head,
  type LibraryApi,
  type Save,
} from './sync-protocol.ts';

type Json = (status: number, body: unknown) => Response;

const NAME = /^[\w-]{8,64}$/;
const header = (request: Request, name: string) => request.headers.get(`X-Bookshelf-${name}`) ?? '';
const numberIn = (request: Request, name: string) => {
  const text = header(request, name);
  return /^\d{1,15}$/.test(text) ? Number(text) : null;
};
const plain = ({ number, generation, schema }: Head) => ({ number, generation, schema });

export async function syncAnswer(
  request: Request,
  url: URL,
  site: {
    origin: string;
    directory: DirectoryApi;
    tokenHash: string | null;
    libraryOf: (accountId: string) => LibraryApi;
    json: Json;
  },
): Promise<Response> {
  const { json } = site;
  const session = site.tokenHash === null ? null : await site.directory.session(site.tokenHash);
  if (!session) return json(401, { error: 'signed-out' });
  if (header(request, 'Account') !== session.accountId)
    return json(409, { error: 'another-account' });
  if (request.method !== 'GET' && request.headers.get('Origin') !== site.origin)
    return json(403, { error: 'origin' });
  const library = site.libraryOf(session.accountId);
  const device = header(request, 'Device');
  if (!NAME.test(device)) return json(400, { error: 'device' });
  const gone = () => json(401, { error: 'signed-out' });

  switch (`${request.method} ${url.pathname}`) {
    case 'POST /api/sync/join': {
      const head = await library.join(device);
      return head === 'closed' ? gone() : json(200, plain(head));
    }
    case 'GET /api/sync/head': {
      const head = await library.head(device);
      return head === 'closed' ? gone() : json(200, { ...plain(head), known: head.known });
    }
    case 'GET /api/sync/copies': {
      const copies = await library.copies();
      if (copies === 'closed') return gone();
      return json(200, {
        copies: copies.map((copy: CopyInfo) => ({ ...plain(copy), at: copy.at, size: copy.size })),
      });
    }
    case 'GET /api/sync/copy': {
      const asked = url.searchParams.get('number') ?? '';
      if (!/^\d{1,15}$/.test(asked)) return json(400, { error: 'number' });
      const copy = await library.copy(Number(asked));
      if (copy === 'closed') return gone();
      if (copy === 'none') return json(410, { error: 'pruned' });
      return new Response(copy.bytes, {
        headers: {
          'Content-Type': 'application/octet-stream',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
          'X-Bookshelf-Account': session.accountId,
          'X-Bookshelf-Number': String(copy.number),
          'X-Bookshelf-Generation': String(copy.generation),
          'X-Bookshelf-Schema': String(copy.schema),
        },
      });
    }
    case 'PUT /api/sync/copy': {
      if (request.headers.get('Content-Type') !== 'application/octet-stream')
        return json(415, { error: 'type' });
      const save = saveOf(request, device);
      if (save === null) return json(400, { error: 'save' });
      const bytes = await bytesOf(request);
      if (bytes === 'too-big') return json(413, { error: 'too-big' });
      if (bytes.byteLength === 0) return json(400, { error: 'empty' });
      const answer = await library.save(save, bytes);
      switch (answer.result) {
        case 'saved':
          return json(200, plain(answer));
        case 'moved':
        case 'older-app':
          return json(409, { error: answer.result, ...plain(answer) });
        case 'unknown-device':
          return json(409, { error: answer.result });
        case 'too-many':
          return json(429, { error: answer.result });
        case 'closed':
          return gone();
      }
    }
  }
  return json(404, { error: 'not-found' });
}

function saveOf(request: Request, device: string): Save | null {
  const [seq, number, generation, schema] = ['Seq', 'Number', 'Generation', 'Schema'].map((name) =>
    numberIn(request, name),
  );
  const op = header(request, 'Op');
  const kind = header(request, 'Kind');
  if (seq == null || number == null || generation == null || schema == null) return null;
  if (!NAME.test(op) || (kind !== 'save' && kind !== 'replace')) return null;
  return { device, seq, op, kind, number, generation, schema };
}

/** Read no further than allowed, whatever its length is said to be. */
async function bytesOf(request: Request): Promise<ArrayBuffer | 'too-big'> {
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_COPY_BYTES) return 'too-big';
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = (request.body as ReadableStream<Uint8Array> | null)?.getReader();
  for (let part = await reader?.read(); part?.value; part = await reader?.read()) {
    size += part.value.byteLength;
    if (size > MAX_COPY_BYTES) {
      await reader?.cancel();
      return 'too-big';
    }
    parts.push(part.value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.byteLength;
  }
  return all.buffer;
}
