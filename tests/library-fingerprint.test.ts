import { describe, expect, it } from 'vitest';
import { libraryFingerprint } from '../src/dev/library-fingerprint';

describe('libraryFingerprint', () => {
  it('hashes ordered rows, challenges, and cover digests deterministically', async () => {
    const original = globalThis.crypto;
    const fakeCrypto = { subtle: { digest: (_algorithm: AlgorithmIdentifier, data: BufferSource) => {
      const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      const out = new Uint8Array(32); out.fill(bytes.reduce((sum, b) => (sum + b) & 255, 0)); return Promise.resolve(out.buffer);
    } } } as Crypto;
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: fakeCrypto });
    const db = { select: (sql: string) => Promise.resolve(sql.includes('booksTable') ? [{ id: 1, title: 'One', has_cover: 1 }] : [{ value: 'challenge' }]) };
    const covers = { read: () => Promise.resolve(new Uint8Array([9])) };
    const result = await libraryFingerprint(db as never, covers as never);
    expect(result).toHaveLength(64);
    expect(await libraryFingerprint(db as never, covers as never)).toBe(result);
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: original });
  });
});
