// Port of lib/core/constants/enums/display_type.dart; JSON names as in DisplayCubit (display_cubit.dart).
export const DisplayType = { list: 0, compactList: 1, grid: 2, detailedGrid: 3 } as const;
export type DisplayType = (typeof DisplayType)[keyof typeof DisplayType];

const NAMES: Record<DisplayType, string> = {
  [DisplayType.list]: 'list',
  [DisplayType.compactList]: 'list_compact',
  [DisplayType.grid]: 'grid',
  [DisplayType.detailedGrid]: 'grid_detailed',
};

export const displayTypeName = (t: DisplayType): string => NAMES[t];

/** DisplayCubit `display_state` name → DisplayType; null when unknown (Dart: defaults). */
export function parseDisplayType(value: unknown): DisplayType | null {
  const hit = Object.entries(NAMES).find(([, n]) => n === value);
  return hit ? (Number(hit[0]) as DisplayType) : null;
}
