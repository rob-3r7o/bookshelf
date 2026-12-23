/// <reference lib="webworker" />
// One request per worker: ./zip.ts starts it, reads the one reply and terminates it.
import { unzipWithin, zipEntries, zipErrorOf } from './zip-core';
import type { ZipRequest, ZipResponse } from './zip-messages';

const reply = (response: ZipResponse, buffers: Iterable<ArrayBufferLike> = []) =>
  self.postMessage(response, [...new Set(buffers)] as ArrayBuffer[]);

async function handle(request: ZipRequest): Promise<void> {
  if (request.op === 'zip') {
    const bytes = zipEntries(request.entries);
    reply({ ok: true, op: 'zip', bytes }, [bytes.buffer]);
    return;
  }
  const { source, limits } = request;
  const bytes = source instanceof Blob ? new Uint8Array(await source.arrayBuffer()) : source;
  const files = unzipWithin(bytes, limits);
  reply(
    { ok: true, op: 'unzip', files },
    Object.values(files).map((f) => f.buffer),
  );
}

self.onmessage = (event: MessageEvent<ZipRequest>) => {
  handle(event.data).catch((e: unknown) => {
    const { reason, message } = zipErrorOf(e);
    reply({ ok: false, reason, message });
  });
};
