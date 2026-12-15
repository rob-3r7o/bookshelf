import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  runFetchCase,
  formatResultsMarkdown,
  type ProbeResult,
} from '../../src/dev/cors-probe/run-probe';
import type { ProbeCase } from '../../src/dev/cors-probe/probe-cases';

const sampleCase: ProbeCase = {
  id: 'json',
  label: 'JSON case',
  kind: 'json',
  url: 'https://openlibrary.org/test.json',
};

describe('OpenLibrary probe result classification', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('classifies an opaque no-cors retry as CORS blocked', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockRejectedValueOnce(new TypeError('Failed to fetch'))
        .mockResolvedValueOnce({ type: 'opaque' }),
    );
    const result = await runFetchCase(sampleCase);
    expect(result.failure).toBe('cors-blocked');
    expect(result.readable).toBe(false);
  });

  it('classifies a failed no-cors retry as a network error', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockRejectedValueOnce(new TypeError('Failed to fetch'))
        .mockRejectedValueOnce(new TypeError('offline')),
    );
    expect((await runFetchCase(sampleCase)).failure).toBe('network-error');
  });

  it('classifies HTTP errors and successful JSON parsing', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response('{}', { status: 404 }))
        .mockResolvedValueOnce(new Response('{"ok":true}', { status: 200 })),
    );
    const http = await runFetchCase(sampleCase);
    const success = await runFetchCase(sampleCase);
    expect(http.failure).toBe('http');
    expect(success.failure).toBeNull();
    expect(success.decoded).toBe(true);
  });
});

describe('Markdown formatter', () => {
  it('formats a table and escapes cell delimiters', () => {
    const result: ProbeResult = {
      caseId: 'x',
      caseLabel: 'A | B',
      kind: 'json',
      method: 'fetch',
      requestedUrl: 'https://openlibrary.org/x',
      status: 200,
      finalUrl: 'https://openlibrary.org/x',
      redirected: false,
      readable: true,
      decoded: true,
      size: 2,
      failure: null,
      error: null,
    };
    expect(formatResultsMarkdown([result])).toBe(
      '| Case | Method | Status | Final URL | Redirected | Readable | Decoded | Size | Error |\n| A \\| B | fetch | 200 | https://openlibrary.org/x | false | true | true | 2 | — |',
    );
  });
});
