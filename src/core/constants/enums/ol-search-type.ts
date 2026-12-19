// Port of lib/core/constants/enums/ol_search_type.dart (declaration order = Dart enum index)
export const OLSearchType = {
  general: 0,
  title: 1,
  author: 2,
  isbn: 3,
  openlibraryId: 4,
} as const;
export type OLSearchType = (typeof OLSearchType)[keyof typeof OLSearchType];
