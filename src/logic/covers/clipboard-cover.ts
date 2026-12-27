// "Paste cover" (plans/phase-11.md, decision 7): a picture from the clipboard or, when there is only
// the address of one, the picture from its own site, if that site lets a web page read it.
import { OpenLibraryService } from '../../resources/open-library-service';
import type { DecodeImage } from '../open-library/decode-image';
import { downloadPicture } from '../open-library/download-cover';
import { checkedCover, type Digest } from './checked-cover';
import type { ClipboardCover } from './types';

export const ADDRESS_TIMEOUT_MS = 20_000;

export interface ClipboardDeps {
  /** Defaults to `navigator.clipboard`. */
  clipboard?: Pick<Clipboard, 'read'> | null;
  fetch?: typeof fetch;
  decode?: DecodeImage;
  digest?: Digest;
  /** Stops the download of an address. */
  signal?: AbortSignal;
}

const none = (why: 'empty' | 'refused' | 'unsupported' | 'address'): ClipboardCover => ({
  kind: 'none',
  why,
});

/** Call it straight in the click: `clipboard.read()` is its first step. */
export function readClipboardCover(deps: ClipboardDeps = {}): Promise<ClipboardCover> {
  // Before any await: Safari and Firefox refuse a read that no longer belongs to a click.
  const clipboard = deps.clipboard === undefined ? globalThis.navigator?.clipboard : deps.clipboard;
  if (typeof clipboard?.read !== 'function') return Promise.resolve(none('unsupported'));
  try {
    return clipboard.read().then((items) => coverOf(items, deps), notRead);
  } catch (e) {
    return Promise.resolve(notRead(e));
  }
}

/** Chrome says an empty clipboard, or one with nothing it can give, with these errors. */
function notRead(e: unknown): ClipboardCover {
  const name = e instanceof DOMException ? e.name : '';
  return none(name === 'DataError' || name === 'NotFoundError' ? 'empty' : 'refused');
}

async function coverOf(items: ClipboardItems, deps: ClipboardDeps): Promise<ClipboardCover> {
  try {
    // A picture wins over the text a browser puts beside it (often its address).
    for (const item of items) {
      const type = item.types.find((t) => t.startsWith('image/'));
      if (type) return { kind: 'image', blob: await item.getType(type) };
    }
    for (const item of items) {
      if (!item.types.includes('text/plain')) continue;
      return await fromAddress((await (await item.getType('text/plain')).text()).trim(), deps);
    }
  } catch (e) {
    console.warn('The clipboard could not be read', e);
    return none('refused');
  }
  return none('empty');
}

async function fromAddress(words: string, deps: ClipboardDeps): Promise<ClipboardCover> {
  if (!/^https?:\/\/\S+$/i.test(words)) return none('empty');
  let url: URL;
  try {
    url = new URL(words);
  } catch {
    return none('empty');
  }
  if (url.protocol !== 'https:') return none('address');
  const result = await downloadPicture(url.href, url.origin, {
    service: new OpenLibraryService({
      ...(deps.fetch ? { fetch: deps.fetch } : {}),
      timeoutMs: ADDRESS_TIMEOUT_MS,
    }),
    ...(deps.signal ? { signal: deps.signal } : {}),
    ...(deps.decode ? { decode: deps.decode } : {}),
  });
  const cover =
    result.kind === 'found'
      ? await checkedCover(result, deps.digest ? { digest: deps.digest } : {})
      : null;
  return cover === null
    ? none('address')
    : { kind: 'image', blob: new Blob([new Uint8Array(cover.bytes)], { type: cover.contentType }) };
}
