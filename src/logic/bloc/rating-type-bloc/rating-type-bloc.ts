// Port of lib/logic/bloc/rating_type_bloc (persisted as 'RatingTypeBloc').
import { createStore, type StoreApi } from 'zustand/vanilla';
import { RatingType, ratingTypeName } from '../../../core/constants/enums/rating-type';
import { isRecord, prefPersistence, type PrefOptions } from '../../persist';

export interface RatingTypeState {
  ratingType: RatingType;
  /** `RatingTypeChange`. */
  change(ratingType: RatingType): void;
}

export function createRatingTypeBloc(opts?: PrefOptions): StoreApi<RatingTypeState> {
  const persist = prefPersistence(
    'RatingTypeBloc',
    {
      // Dart: 'number' → number, anything else → bar.
      fromJson: (json: unknown) =>
        isRecord(json) && json.rating_type === 'number' ? RatingType.number : RatingType.bar,
      toJson: (t: RatingType) => ({ rating_type: ratingTypeName(t) }),
    },
    opts,
  );
  return createStore<RatingTypeState>((set) => ({
    ratingType: persist.load() ?? RatingType.bar,
    change(ratingType) {
      set({ ratingType });
      persist.save(ratingType);
    },
  }));
}
