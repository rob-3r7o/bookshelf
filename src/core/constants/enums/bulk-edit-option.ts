// Port of lib/core/constants/enums/bulk_edit_option.dart.
export const BulkEditOption = { format: 0, publisher: 1, author: 2, delete: 3 } as const;
export type BulkEditOption = (typeof BulkEditOption)[keyof typeof BulkEditOption];
