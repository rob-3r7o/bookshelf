// In trouble a source says "nothing" with status 200, too, for a hundred editions that it has. What it
// does not know is remembered and not asked again soon, so every such question also names something
// that it surely knows. No Dart counterpart.
import { RequestFailed } from './http.ts';

export const WITNESS = {
  /** Nineteen Eighty-Four, which has editions in every language that is asked for. */
  work: 1168083,
  /** The same by its number at Goodreads. */
  goodreads: 153313,
  /** Animal Farm. */
  edition: 23269355,
  /** George Orwell. */
  author: 'OL118077A',
} as const;

/** The keys to ask for, and the witness. */
export const withWitness = <K>(keys: readonly K[], witness: K): K[] => [
  ...new Set([...keys, witness]),
];

/**
 * The answers for `asked`. Without a single one, not even for the witness, it was no answer; when only
 * the witness is missing, its number may have changed.
 */
export function heard<K, V>(
  answers: ReadonlyMap<K, V>,
  asked: readonly K[],
  source: string,
): Map<K, V> {
  if (answers.size === 0) throw new RequestFailed(`${source}: an empty answer`, 200);
  const wanted = new Set(asked);
  return new Map([...answers].filter(([key]) => wanted.has(key)));
}
