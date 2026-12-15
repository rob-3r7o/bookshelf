import { describe, expect, it } from 'vitest';
import {
  DbUnavailableError,
  DbRemoteError,
  mapDatabaseOpenError,
  PRIVATE_BROWSING_MESSAGE,
} from '../../src/database/db-client';

describe('database open errors', () => {
  it('maps WebKit OPFS transient failures to the unavailable state message', () => {
    const error = new DOMException(
      'createSyncAccessHandle: unknown transient reason',
      'UnknownError',
    );

    const mapped = mapDatabaseOpenError(error);

    expect(mapped).toBeInstanceOf(DbUnavailableError);
    expect((mapped as Error).message).toBe(PRIVATE_BROWSING_MESSAGE);
  });

  it('maps a serialized worker transient failure to the unavailable state message', () => {
    const remote = new DbRemoteError({
      name: 'UnknownError',
      message: 'The operation failed for an unknown transient reason (e.g. out of memory).',
    });

    const mapped = mapDatabaseOpenError(remote);

    expect(mapped).toBeInstanceOf(DbUnavailableError);
    expect((mapped as Error).message).toBe(PRIVATE_BROWSING_MESSAGE);
  });

  it('preserves unrelated database failures', () => {
    const error = new Error('database worker failed');
    expect(mapDatabaseOpenError(error)).toBe(error);
  });
});
