import { once } from 'node:events';
import { createServer, get } from 'node:http';

/** A disposable origin in front of the production server, so that it can really be disconnected. */
export async function origin(production: string) {
  const upstream = new URL(production);
  const server = createServer((request, response) => {
    get({ hostname: upstream.hostname, port: upstream.port, path: request.url }, (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(response);
    }).on('error', () => response.destroy());
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing local port');
  return {
    url: `http://127.0.0.1:${address.port}`,
    async disconnect() {
      if (!server.listening) return;
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    },
  };
}
