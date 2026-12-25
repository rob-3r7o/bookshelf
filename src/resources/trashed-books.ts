// The books in the trash as the suggestions need them: by name, to leave them out. Apart from the
// repository, which is in the app's first script, and without reading whole books: a trash can be
// large, and it is asked for after every change of the library. No Dart counterpart.
import type { AsyncDb } from '../core/helpers/backup/backup-general';

export interface TrashedBook {
  title: string;
  author: string;
  olid: string | null;
}

export async function trashedBooks(db: AsyncDb): Promise<TrashedBook[]> {
  const rows = await db.select('SELECT title, author, olid FROM booksTable WHERE deleted = 1');
  return rows.map(({ title, author, olid }) => ({
    title: typeof title === 'string' ? title : '',
    author: typeof author === 'string' ? author : '',
    olid: typeof olid === 'string' ? olid : null,
  }));
}
