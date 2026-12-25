// Many keys asked about in questions of a certain size. A source in trouble costs only the answers
// it does not give: they are put off to the next run. No Dart counterpart.
import { RequestFailed } from './http.ts';

/** `size` at a time. */
export function* chunks<T>(list: readonly T[], size: number): Generator<T[]> {
  for (let at = 0; at < list.length; at += size) yield list.slice(at, at + size);
}

/**
 * Calls `ask` for all keys, `size` at a time, and gives those that had no answer, or were not asked
 * for lack of time. Some questions are too much for a server whenever they are asked, others only
 * now: those that failed are asked again in halves and then in quarters, after all the others.
 */
export async function askAll<K>(
  keys: readonly K[],
  size: number,
  ask: (part: K[]) => Promise<void>,
  hasTime: () => boolean = () => true,
): Promise<K[]> {
  const queue = [...chunks(keys, size)];
  const open: K[] = [];
  // Grows while it goes on. When the client has given up, the rest fails at once.
  for (const part of queue) {
    if (!hasTime()) {
      open.push(...part);
      continue;
    }
    try {
      await ask(part);
    } catch (error) {
      if (!(error instanceof RequestFailed)) throw error;
      if (part.length <= Math.max(1, size / 4)) open.push(...part);
      else queue.push(...chunks(part, Math.ceil(part.length / 2)));
    }
  }
  return open;
}
