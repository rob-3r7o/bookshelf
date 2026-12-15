export class NewerDatabaseError extends Error {
  constructor(
    readonly track: 'upstream' | 'web',
    readonly found: number,
    readonly supported: number,
  ) {
    super(
      `Database ${track} version ${found} is newer than this app supports (${supported}). ` +
        'Update Bookshelf; the database was not modified.',
    );
    this.name = 'NewerDatabaseError';
  }
}
