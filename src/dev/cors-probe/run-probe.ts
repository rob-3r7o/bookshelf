import type { ProbeCase } from './probe-cases';

export type ProbeFailure = 'cors-blocked' | 'network-error' | 'http' | null;
export type ProbeMethod = 'fetch' | 'img-canvas';

export interface ProbeResult {
  caseId: string;
  caseLabel: string;
  kind: ProbeCase['kind'];
  method: ProbeMethod;
  requestedUrl: string;
  status: number | null;
  finalUrl: string | null;
  redirected: boolean | null;
  readable: boolean;
  decoded: boolean | null;
  size: number | null;
  failure: ProbeFailure;
  error: string | null;
}

const timeoutMs = 20_000;

function errorText(error: unknown): string {
  if (error instanceof DOMException && error.name === 'AbortError') return 'timeout';
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

function timed<T>(promise: Promise<T>, controller: AbortController): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      controller.abort();
      reject(new DOMException('Timed out', 'AbortError'));
    }, timeoutMs);
    promise.then(resolve, reject).finally(() => globalThis.clearTimeout(timer));
  });
}

export async function runFetchCase(probeCase: ProbeCase): Promise<ProbeResult> {
  const controller = new AbortController();
  try {
    const response = await timed(
      fetch(probeCase.url, { mode: 'cors', redirect: 'follow', signal: controller.signal }),
      controller,
    );
    const base: ProbeResult = {
      caseId: probeCase.id,
      caseLabel: probeCase.label,
      kind: probeCase.kind,
      method: 'fetch',
      requestedUrl: probeCase.url,
      status: response.status,
      finalUrl: response.url,
      redirected: response.redirected,
      readable: true,
      decoded: null,
      size: null,
      failure: response.ok ? null : 'http',
      error: null,
    };
    if (!response.ok) return base;
    try {
      const blob = await timed(response.blob(), controller);
      if (probeCase.kind === 'json') {
        try {
          JSON.parse(await blob.text());
          return { ...base, decoded: true, size: blob.size };
        } catch (error) {
          return {
            ...base,
            decoded: false,
            size: blob.size,
            error: `JSON parse: ${errorText(error)}`,
          };
        }
      }
      try {
        const bitmap = await timed(createImageBitmap(blob), controller);
        bitmap.close();
        return { ...base, decoded: true, size: blob.size };
      } catch (error) {
        return {
          ...base,
          decoded: false,
          size: blob.size,
          error: `Image decode: ${errorText(error)}`,
        };
      }
    } catch (error) {
      return {
        ...base,
        readable: false,
        failure: error instanceof TypeError ? 'cors-blocked' : null,
        error: errorText(error),
      };
    }
  } catch (error) {
    if (error instanceof TypeError) {
      try {
        const opaque = await timed(
          fetch(probeCase.url, { mode: 'no-cors', redirect: 'follow', signal: controller.signal }),
          controller,
        );
        if (opaque.type !== 'opaque')
          throw new Error('no-cors retry was not opaque', { cause: error });
        return {
          caseId: probeCase.id,
          caseLabel: probeCase.label,
          kind: probeCase.kind,
          method: 'fetch',
          requestedUrl: probeCase.url,
          status: null,
          finalUrl: null,
          redirected: null,
          readable: false,
          decoded: null,
          size: null,
          failure: 'cors-blocked',
          error: errorText(error),
        };
      } catch (retryError) {
        return {
          caseId: probeCase.id,
          caseLabel: probeCase.label,
          kind: probeCase.kind,
          method: 'fetch',
          requestedUrl: probeCase.url,
          status: null,
          finalUrl: null,
          redirected: null,
          readable: false,
          decoded: null,
          size: null,
          failure: 'network-error',
          error: errorText(retryError),
        };
      }
    }
    return {
      caseId: probeCase.id,
      caseLabel: probeCase.label,
      kind: probeCase.kind,
      method: 'fetch',
      requestedUrl: probeCase.url,
      status: null,
      finalUrl: null,
      redirected: null,
      readable: false,
      decoded: null,
      size: null,
      failure: null,
      error: errorText(error),
    };
  }
}

export async function runImageElementCase(probeCase: ProbeCase): Promise<ProbeResult> {
  const controller = new AbortController();
  const base = {
    caseId: probeCase.id,
    caseLabel: probeCase.label,
    kind: probeCase.kind,
    method: 'img-canvas' as const,
    requestedUrl: probeCase.url,
    status: null,
    finalUrl: null,
    redirected: null,
    readable: false,
  };
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    let done = false;
    const finish = (result: ProbeResult) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      controller.abort();
      image.onload = null;
      image.onerror = null;
      resolve(result);
    };
    const timer = window.setTimeout(
      () =>
        finish({
          ...base,
          decoded: false,
          size: null,
          failure: 'network-error',
          error: 'timeout',
        }),
      timeoutMs,
    );
    image.onerror = () =>
      finish({
        ...base,
        decoded: false,
        size: null,
        failure: 'network-error',
        error: 'img load failed',
      });
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d');
      if (!context) {
        finish({
          ...base,
          decoded: true,
          size: null,
          failure: null,
          error: 'canvas context unavailable',
        });
        return;
      }
      try {
        context.drawImage(image, 0, 0);
        canvas.toBlob(
          (blob) =>
            finish({
              ...base,
              decoded: true,
              size: blob?.size ?? null,
              failure: null,
              error: null,
            }),
          'image/png',
        );
      } catch (error) {
        const tainted = error instanceof DOMException && error.name === 'SecurityError';
        finish({
          ...base,
          decoded: true,
          size: null,
          failure: tainted ? 'cors-blocked' : null,
          error: tainted ? `tainted canvas SecurityError: ${error.message}` : errorText(error),
        });
      }
    };
    image.src = probeCase.url;
  });
}

export async function runProbe(cases: ProbeCase[]): Promise<ProbeResult[]> {
  const results: ProbeResult[] = [];
  for (const probeCase of cases) {
    results.push(await runFetchCase(probeCase));
    if (probeCase.kind === 'image') results.push(await runImageElementCase(probeCase));
  }
  return results;
}

export function formatResultsMarkdown(results: ProbeResult[]): string {
  const escape = (value: string) => value.replaceAll('|', '\\|').replaceAll('\n', ' ');
  const headers = [
    'Case',
    'Method',
    'Status',
    'Final URL',
    'Redirected',
    'Readable',
    'Decoded',
    'Size',
    'Error',
  ];
  const rows = results.map((r) =>
    [
      r.caseLabel,
      r.method,
      r.status === null ? '—' : String(r.status),
      r.finalUrl ?? '—',
      r.redirected === null ? '—' : String(r.redirected),
      String(r.readable),
      r.decoded === null ? '—' : String(r.decoded),
      r.size === null ? '—' : String(r.size),
      r.error ?? r.failure ?? '—',
    ].map((cell) => escape(cell)),
  );
  return [headers, ...rows].map((row) => `| ${row.join(' | ')} |`).join('\n');
}
