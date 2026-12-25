// Answers kept in files, for work on the builder: nothing is asked twice. No Dart counterpart.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { Ask, Polite } from './http.ts';

/** The file of an answer; the body of the question is part of its name. */
export const keptFile = (folder: string, url: string, ask: Ask = {}): string =>
  join(
    folder,
    `${createHash('sha256')
      .update(`${url}\n${ask.body ?? ''}`)
      .digest('hex')
      .slice(0, 32)}.gz`,
  );

export function writeKept(file: string, bytes: Uint8Array): void {
  writeFileSync(`${file}.part`, gzipSync(bytes, { level: 4 }));
  renameSync(`${file}.part`, file);
}

/** Asks `client` only for what is not in the folder yet. "Not found" is kept as an empty file. */
export function keeping(client: Polite, folder: string): Polite {
  mkdirSync(folder, { recursive: true });
  async function bytes(url: string, ask: Ask = {}): Promise<Uint8Array | null> {
    const file = keptFile(folder, url, ask);
    if (existsSync(file)) {
      const kept = gunzipSync(readFileSync(file));
      return kept.length === 0 ? null : kept;
    }
    const answer = await client.bytes(url, ask);
    writeKept(file, answer ?? new Uint8Array());
    return answer;
  }
  const text = async (url: string, ask?: Ask) => {
    const answer = await bytes(url, ask);
    return answer === null ? null : new TextDecoder().decode(answer);
  };
  return {
    bytes,
    text,
    json: async (url, ask) => {
      const answer = await text(url, ask);
      return answer === null ? null : (JSON.parse(answer) as unknown);
    },
  };
}
