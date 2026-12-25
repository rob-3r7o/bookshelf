// Answers kept in files, for work on the builder: nothing is asked twice. No Dart counterpart.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { RequestFailed, type Ask, type Polite } from './http.ts';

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
  /** `fits` tells an answer from half of one, which is not kept. */
  async function bytes(
    url: string,
    ask: Ask = {},
    fits: (answer: Uint8Array) => void = () => undefined,
  ): Promise<Uint8Array | null> {
    const file = keptFile(folder, url, ask);
    if (existsSync(file)) {
      const kept = gunzipSync(readFileSync(file));
      return kept.length === 0 ? null : kept;
    }
    const answer = await client.bytes(url, ask);
    if (answer !== null) fits(answer);
    writeKept(file, answer ?? new Uint8Array());
    return answer;
  }
  const decoded = (answer: Uint8Array) => new TextDecoder().decode(answer);
  return {
    bytes: (url, ask) => bytes(url, ask),
    text: async (url, ask) => {
      const answer = await bytes(url, ask);
      return answer === null ? null : decoded(answer);
    },
    json: async (url, ask) => {
      let json: unknown = null;
      const read = (answer: Uint8Array) => {
        try {
          json = JSON.parse(decoded(answer));
        } catch {
          throw new RequestFailed(`${url}: not JSON`, 200);
        }
      };
      const answer = await bytes(url, ask, read);
      if (answer !== null && json === null) read(answer);
      return json;
    },
  };
}
