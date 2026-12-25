// How alike books are by what is said about them: the shelves of goodbooks, or Open Library's
// subjects and authors. For books that the ratings do not know, and to tell taste from habit where
// they do. No Dart counterpart.

/** Books as vectors of length 1, and for every feature the books that have it. */
export interface Vectors {
  /** One entry a book: places of its features and their weights. */
  features: Int32Array[];
  weights: Float32Array[];
  /** One entry a feature. */
  books: Int32Array[];
  strength: Float32Array[];
}

export interface VectorOptions {
  /** A feature of fewer books connects nothing; one of a larger share of them says nothing. */
  least?: number;
  mostShare?: number;
}

/**
 * `of[book]` lists the features of a book with how strongly it has them. A feature counts the more
 * the fewer books have it.
 */
export function vectorsOf(
  of: readonly (readonly (readonly [feature: string, amount: number])[])[],
  { least = 3, mostShare = 0.25 }: VectorOptions = {},
): Vectors {
  const count = new Map<string, number>();
  for (const list of of) for (const [name] of list) count.set(name, (count.get(name) ?? 0) + 1);
  const known = of.filter((list) => list.length > 0).length;
  const place = new Map<string, number>();
  const rarity: number[] = [];
  for (const [name, books] of count)
    if (books >= least && books <= Math.max(least, known * mostShare)) {
      place.set(name, rarity.length);
      rarity.push(Math.log(known / books));
    }
  const features: Int32Array[] = [];
  const weights: Float32Array[] = [];
  const perFeature: [number, number][][] = rarity.map(() => []);
  of.forEach((list, book) => {
    const used = list.filter(([name]) => place.has(name));
    const at = Int32Array.from(used, ([name]) => place.get(name)!);
    const weight = Float32Array.from(used, ([, amount], i) => amount * rarity[at[i]!]!);
    const length = Math.hypot(...weight) || 1;
    for (let i = 0; i < weight.length; i++) {
      weight[i]! /= length;
      perFeature[at[i]!]!.push([book, weight[i]!]);
    }
    features.push(at);
    weights.push(weight);
  });
  return {
    features,
    weights,
    books: perFeature.map((list) => Int32Array.from(list, ([book]) => book)),
    strength: perFeature.map((list) => Float32Array.from(list, ([, weight]) => weight)),
  };
}

/** Adds to `into` how alike every other book is to `book`, from 0 to `factor`. */
export function addAlike(vectors: Vectors, book: number, factor: number, into: Float64Array): void {
  const features = vectors.features[book]!;
  const weights = vectors.weights[book]!;
  for (let i = 0; i < features.length; i++) {
    const books = vectors.books[features[i]!]!;
    const strength = vectors.strength[features[i]!]!;
    const weight = weights[i]! * factor;
    for (let at = 0; at < books.length; at++) into[books[at]!]! += strength[at]! * weight;
  }
}
