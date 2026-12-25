// "Readers of this also liked", made ready for adding up: every book with the books it is linked
// to, whichever of the two has the other in its list.
import { WEIGHTS, type Catalogue } from '../../../model/discover/catalogue.ts';

export interface Links {
  /** The links of book `i` are at `start[i]` up to `start[i + 1]`. */
  readonly start: Uint32Array;
  readonly to: Uint32Array;
  /** How strongly `i` leads there, and from there back to `i`; 0 to 1. */
  readonly there: Float32Array;
  readonly back: Float32Array;
}

/** `turned` is what a link counts in the other direction. */
export function linksOf({ like, weight }: Catalogue, turned: number): Links {
  const count = like.length;
  const incoming = new Uint32Array(count + 1);
  for (const list of like) for (const to of list) incoming[to + 1]!++;
  for (let i = 0; i < count; i++) incoming[i + 1]! += incoming[i]!;
  const total = incoming[count]!;
  const from = new Uint32Array(total);
  const strength = new Float32Array(total);
  const next = incoming.slice();
  const strengthAt = (at: number, place: number) =>
    (WEIGHTS.indexOf(weight[at]![place]!) + 1) / WEIGHTS.length;
  for (let i = 0; i < count; i++)
    like[i]!.forEach((to, place) => {
      const slot = next[to]!++;
      from[slot] = i;
      strength[slot] = strengthAt(i, place);
    });

  const start = new Uint32Array(count + 1);
  const to = new Uint32Array(2 * total);
  const there = new Float32Array(2 * total);
  const back = new Float32Array(2 * total);
  // Where the book at hand has another one in its list.
  const slotOf = new Int32Array(count).fill(-1);
  let end = 0;
  for (let i = 0; i < count; i++) {
    const begin = end;
    like[i]!.forEach((other, place) => {
      slotOf[other] = end;
      to[end] = other;
      there[end++] = strengthAt(i, place);
    });
    for (let slot = incoming[i]!; slot < incoming[i + 1]!; slot++) {
      const other = from[slot]!;
      const known = slotOf[other]!;
      if (known >= begin) back[known] = strength[slot]!;
      else {
        to[end] = other;
        back[end++] = strength[slot]!;
      }
    }
    start[i + 1] = end;
  }
  for (let slot = 0; slot < end; slot++) {
    const [forth, backwards] = [there[slot]!, back[slot]!];
    there[slot] = forth + turned * backwards;
    back[slot] = backwards + turned * forth;
  }
  return { start, to: to.slice(0, end), there: there.slice(0, end), back: back.slice(0, end) };
}
