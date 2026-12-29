// The headers of public/_headers that hold for every address, for the preview server: the browser
// tests run under the same Content-Security-Policy as the live site. (The caching rules stay with
// the host: they are per path, and the tests replace files that the host never would.)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

const FILE = join(import.meta.dirname, '../public/_headers');

/** The headers below the line `/*`. */
export function headersOfEveryPage(text = readFileSync(FILE, 'utf8')): Record<string, string> {
  const headers: Record<string, string> = {};
  let everyPage = false;
  for (const line of text.split('\n')) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      everyPage = line.trim() === '/*';
      continue;
    }
    const colon = line.indexOf(':');
    if (everyPage) headers[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
  }
  return headers;
}

export function siteHeaders(): Plugin {
  return {
    name: 'bookshelf-site-headers',
    configurePreviewServer(server) {
      const headers = Object.entries(headersOfEveryPage());
      server.middlewares.use((_request, response, next) => {
        for (const [name, value] of headers) response.setHeader(name, value);
        next();
      });
    },
  };
}
