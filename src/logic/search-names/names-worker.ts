/// <reference lib="webworker" />
// Suggestions and corrections off the main thread, from the catalogue that Discover keeps on the device
// (and downloads for both when there is none). It is ended with the page that asks.
import { parseCatalogue, type Catalogue } from '../../model/discover/catalogue';
import { createDataFiles } from '../discover/data-files';
import { createNamesIndex, type NamesIndex } from './names-index';
import type { NamesRequest, NamesResponse, NamesStart } from './names-messages';

const FILE = { kind: 'catalogue' } as const;
const RENEW_AFTER_MS = 30 * 24 * 3600_000;

const read = (bytes: ArrayBuffer): Catalogue | null =>
  parseCatalogue(new TextDecoder().decode(bytes));

async function load({ language, mayDownload }: NamesStart): Promise<NamesIndex | null> {
  const files = createDataFiles();
  const kept = await files.kept(FILE);
  let catalogue = kept && read(kept.bytes);
  // Discover renews it whenever it is opened; for who never opens it, that happens here.
  const isOld = !kept || Date.now() - kept.looked > RENEW_AFTER_MS;
  if (mayDownload && (catalogue === null || isOld)) {
    try {
      const fresh = await files.download(FILE);
      const latest = fresh && read(fresh.bytes);
      if (latest) {
        catalogue = latest;
        await fresh.keep();
      }
    } catch (e) {
      console.warn('List of books for the suggestions not loaded', e);
    }
  }
  return catalogue && createNamesIndex(catalogue, language);
}

let index: Promise<NamesIndex | null> = Promise.resolve(null);

self.onmessage = ({ data }: MessageEvent<NamesStart | NamesRequest>) => {
  if (!('call' in data)) {
    index = load(data).catch(() => null);
    return;
  }
  void index.then((names) => {
    const result =
      data.method === 'suggest'
        ? (names?.suggest(data.text, data.scope, data.most) ?? [])
        : (names?.correct(data.text, data.scope) ?? null);
    self.postMessage({ call: data.call, result } satisfies NamesResponse);
  });
};
