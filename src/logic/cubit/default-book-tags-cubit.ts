// Port of lib/logic/cubit/default_book_tags_cubit.dart (persisted as 'DefaultBookTagsCubit').
import { createStore, type StoreApi } from 'zustand/vanilla';
import { dartToString } from '../../core/helpers/dart-string';
import { isRecord, prefPersistence, type PrefOptions } from '../persist';

/** Dart: `(json['default_book_tags'] as List?)?.map((e) => e.toString()) ?? []`. */
export function defaultTagsFromJson(json: unknown): string[] | null {
  if (!isRecord(json)) return null;
  const list = json.default_book_tags;
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list)) throw new Error('default_book_tags is not a list');
  return list.map(dartToString); // Dart: e.toString()
}

export interface DefaultBookTagsState {
  tags: readonly string[];
  /** Dart `updateTag`: removes the tag if present, adds it otherwise. */
  updateTag(tag: string): void;
}

export function createDefaultBookTagsCubit(opts?: PrefOptions): StoreApi<DefaultBookTagsState> {
  const persist = prefPersistence(
    'DefaultBookTagsCubit',
    {
      fromJson: defaultTagsFromJson,
      toJson: (tags: readonly string[]) => ({ default_book_tags: tags }),
    },
    opts,
  );
  const store = createStore<DefaultBookTagsState>((set, get) => ({
    tags: persist.load() ?? [],
    updateTag(tag) {
      const tags = [...get().tags];
      const i = tags.indexOf(tag);
      if (i >= 0)
        tags.splice(i, 1); // Dart List.remove: first match only
      else tags.push(tag);
      set({ tags });
      persist.save(tags);
    },
  }));
  persist.backUp(
    () => store.getState().tags,
    (tags) => store.setState({ tags }),
  );
  return store;
}
