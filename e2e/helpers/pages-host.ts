// The production build behind a host that answers as Cloudflare Pages does: first the rules of
// public/_redirects, for any method, then only GET, everything else is refused. Each has an origin of
// its own, so nothing of another test is there. (The rules' order is that of Cloudflare's own code,
// workers-sdk/packages/pages-shared/asset-server/handler.ts, and was tried with `wrangler pages dev`.)
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';

export interface PagesHost {
  url: string;
  /** Every request that got here, `POST /add/share`. */
  asked: string[];
  /** The next version is there. */
  setWorker(next: Worker): void;
  /** The build that is tested takes the place of `installed`, whose worker goes on being served. */
  deploy(): void;
  close(): Promise<void>;
}
type Worker = 'new' | 'old' | 'none';

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
};
/** A file of a build in this folder; as on the host, the app itself where there is none. */
function fileOf(folder: string, pathname: string): Response {
  const path = join(folder, pathname);
  const found = extname(pathname) !== '' && existsSync(path) ? path : join(folder, 'index.html');
  const type = TYPES[extname(found)] ?? 'application/octet-stream';
  return new Response(new Uint8Array(readFileSync(found)), { headers: { 'Content-Type': type } });
}

/**
 * `worker`: that of the build, one from before pictures could be shared (today's app without the
 * handler), or none at all. `installed`: the folder with a real build of before, served until `deploy`.
 */
export async function pagesHost(worker: Worker = 'new', installed?: string): Promise<PagesHost> {
  let isDeployed = installed === undefined;
  const upstream = process.env.E2E_PROD_URL!;
  const rules = readFileSync('public/_redirects', 'utf8')
    .split('\n')
    .filter((line) => line !== '' && !line.startsWith('#'))
    .map((line) => line.split(/\s+/) as [from: string, to: string, status: string]);
  const asked: string[] = [];

  async function answer(method: string, path: string) {
    const { pathname, search } = new URL(path, upstream);
    const isWorker = pathname === '/sw.js';
    if (!isDeployed) {
      if (method !== 'GET') return new Response(null, { status: 405 });
      return fileOf(installed!, pathname);
    }
    const rule = rules.find(([from]) => from === pathname);
    if (rule) {
      const [to, mark] = rule[1].split('#');
      return new Response(null, {
        status: Number(rule[2]),
        headers: { Location: to + search + (mark ? `#${mark}` : '') },
      });
    }
    if (method !== 'GET' && method !== 'HEAD') return new Response(null, { status: 405 });
    if (isWorker && installed && worker === 'old') return fileOf(installed, pathname);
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
    deploy: () => void (isDeployed = true),
    async close() {
      if (!server.listening) return;
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    },
  };
}
