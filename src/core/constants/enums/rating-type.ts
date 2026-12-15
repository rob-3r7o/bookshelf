// Port of lib/core/constants/enums/rating_type.dart; JSON names as in RatingTypeBloc ('bar'/'number').
export const RatingType = { bar: 0, number: 1 } as const;
export type RatingType = (typeof RatingType)[keyof typeof RatingType];

export const ratingTypeName = (t: RatingType): 'bar' | 'number' =>
  t === RatingType.number ? 'number' : 'bar';

export function parseRatingType(value: unknown): RatingType | null {
  return value === 'bar' ? RatingType.bar : value === 'number' ? RatingType.number : null;
}
