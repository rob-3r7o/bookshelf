// Port of lib/logic/bloc/rating_type_bloc (persisted as 'RatingTypeBloc').
import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  parseRatingType,
  RatingType,
  ratingTypeName,
} from '../../../core/constants/enums/rating-type';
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
      // Dart maps anything but 'number' to bar; Bookshelf rejects unknown values (contract 5) so
      // the fallback to bar is logged.
      fromJson: (json: unknown) => (isRecord(json) ? parseRatingType(json.rating_type) : null),
      toJson: (t: RatingType) => ({ rating_type: ratingTypeName(t) }),
    },
    opts,
  );
  const store = createStore<RatingTypeState>((set) => ({
    ratingType: persist.load() ?? RatingType.bar,
    change(ratingType) {
      set({ ratingType });
      persist.save(ratingType);
    },
  }));
  persist.backUp(
    () => store.getState().ratingType,
    (ratingType) => store.setState({ ratingType }),
  );
  return store;
}
