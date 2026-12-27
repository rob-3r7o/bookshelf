// A response's body with a size limit (plans/phase-11.md, decision 3).

/** The largest picture that is read as a cover. */
export const MAX_COVER_BYTES = 15 * 1024 * 1024;

/**
 * The body, or null when it is longer than `limit`: counted as it comes, whatever `Content-Length`
 * says, and given up at once. `signal` cancels the reading.
 * A response without a stream can't be counted on the way: it is refused by its `Content-Length`
 * before it is read, and by its size after.
 */
export async function readLimited(
  response: Response,
  limit: number = MAX_COVER_BYTES,
  signal?: AbortSignal,
): Promise<Uint8Array | null> {
  const reader = response.body?.getReader();
  if (!reader) {
    if (Number(response.headers.get('content-length')) > limit) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    return bytes.length > limit ? null : bytes;
  }
  const cancel = () => void reader.cancel().catch(() => undefined);
  signal?.addEventListener('abort', cancel, { once: true });
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > limit) {
        cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    signal?.removeEventListener('abort', cancel);
  }
  if (signal?.aborted) throw new DOMException('The request was aborted', 'AbortError');
  const bytes = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return bytes;
}
