// Everything Bookshelf stores in OPFS lives under `bookshelf/`, so another app served from the
// same origin can't collide with it.
export const OPFS_ROOT = 'bookshelf';
export const SAH_POOL_NAME = 'bookshelf-sahpool';
export const SAH_POOL_DIRECTORY = `${OPFS_ROOT}/sqlite`;
/** Web Lock held by the tab that owns the database. */
export const DB_LOCK_NAME = 'bookshelf:database';
