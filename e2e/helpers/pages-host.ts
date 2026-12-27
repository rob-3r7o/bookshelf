// The production build behind a host that answers as Cloudflare Pages does: first the rules of
// public/_redirects, for any method, then only GET, everything else is refused. Each has an origin of
// its own, so nothing of another test is there. (The rules' order is that of Cloudflare's own code,
// workers-sdk/packages/pages-shared/asset-server/handler.ts, and was tried with `wrangler pages dev`.)
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

export interface PagesHost {
  url: string;
  /** Every request that got here, `POST /add/share`. */
  asked: string[];
  /** The next version is there. */
  setWorker(next: Worker): void;
  close(): Promise<void>;
}
type Worker = 'new' | 'old' | 'none';

/** `worker`: that of the build, one from before pictures could be shared, or none at all. */
export async function pagesHost(worker: Worker = 'new'): Promise<PagesHost> {
  const upstream = process.env.E2E_PROD_URL!;
  const rules = readFileSync('public/_redirects', 'utf8')
    .split('\n')
    .filter((line) => line !== '' && !line.startsWith('#'))
    .map((line) => line.split(/\s+/) as [from: string, to: string, status: string]);
  const asked: string[] = [];

  async function answer(method: string, path: string) {
    const { pathname, search } = new URL(path, upstream);
    const rule = rules.find(([from]) => from === pathname);
    if (rule)
      return new Response(null, {
        status: Number(rule[2]),
        headers: { Location: rule[1] + search },
      });
    if (method !== 'GET' && method !== 'HEAD') return new Response(null, { status: 405 });
    const isWorker = pathname === '/sw.js';
    if (isWorker && worker === 'none') return new Response(null, { status: 404 });
    const file = await fetch(upstream + path);
    if (!isWorker || worker === 'new') return file;
    const old = (await file.text()).replace(/importScripts\("[^"]*share-target[^"]*"\),?/, '');
    return new Response(old, { headers: { 'Content-Type': 'text/javascript' } });
  }

  const server = createServer((request, response) => {
    asked.push(`${request.method} ${new URL(request.url!, upstream).pathname}`);
    request.resume(); // what was posted is not looked at
    answer(request.method!, request.url!).then(
      async (found) => {
        const body = Buffer.from(await found.arrayBuffer());
        const headers = Object.fromEntries(found.headers);
        for (const name of ['content-encoding', 'content-length', 'transfer-encoding'])
          delete headers[name];
        response.writeHead(found.status, headers).end(body);
      },
      () => response.destroy(),
    );
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing local port');
  return {
    url: `http://127.0.0.1:${address.port}`,
    asked,
    setWorker: (next) => void (worker = next),
    async close() {
      if (!server.listening) return;
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    },
  };
}
