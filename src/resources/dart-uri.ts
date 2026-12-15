// Not a Dart file: the part of Dart's `Uri.parse(String)` (dart:core, sdk/lib/core/uri.dart) that
// decides which URL the `http` package actually requests, for strings built by interpolation like
// Openreads' `Uri.parse('$baseUrl/search.json?q=$query...')`. Checked against the SDK source and by
// running its scanner tables on sample inputs.
//
// What matters here:
// - The fragment starts at the first `#` and is never sent. Everything after it is lost, so a `#`
//   in a search term drops the rest of the query (including `limit`, `offset`, `fields`).
// - The query keeps `& = + ; , : @ / ? ! $ ' ( ) *` and unreserved characters as they are. Other
//   characters (space, `"`, `<`, `>`, `[`, `]`, `\`, `^`, `` ` ``, `{`, `|`, `}`, controls, non-ASCII)
//   are percent-encoded as UTF-8 (`[`/`]` too, `escapeDelimiters: true`). `+` is not touched.
// - A valid `%XX` escape is kept (hex digits upper-cased), or decoded when it stands for an
//   unreserved character (`%41` -> `A`). A `%` that is not followed by two hex digits becomes `%25`.
// - The path is normalised the same way (without `?`), `\` becomes `/`, and `.`/`..` segments are
//   removed. An empty-looking `//works/...` path is kept as is.
// - Scheme and authority are passed through untouched (ours are constants).

const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const PATH_CHARS = new Set(ALNUM + "!$&'()*+,-./:;=@_~");
const QUERY_CHARS = new Set(ALNUM + "!$&'()*+,-./:;=?@_~");
const UNRESERVED = new Set(ALNUM + '-._~');

const HEX = '0123456789ABCDEF';

function hexValue(c: string | undefined): number {
  return c === undefined ? -1 : '0123456789abcdef'.indexOf(c.toLowerCase());
}

/** Dart `_escapeChar`: UTF-8 percent-encoding of one code point (lone surrogates included). */
function escapeCodePoint(cp: number): string {
  const bytes: number[] = [];
  if (cp <= 0x7f) bytes.push(cp);
  else if (cp <= 0x7ff) bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
  else if (cp <= 0xffff) {
    bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
  } else {
    bytes.push(
      0xf0 | (cp >> 18),
      0x80 | ((cp >> 12) & 0x3f),
      0x80 | ((cp >> 6) & 0x3f),
      0x80 | (cp & 0x3f),
    );
  }
  return bytes.map((b) => `%${HEX[b >> 4]}${HEX[b & 15]}`).join('');
}

/** Dart `_normalize` with `escapeDelimiters: true` (the mode used for path and query). */
function normalizeComponent(s: string, allowed: Set<string>, replaceBackslash: boolean): string {
  let out = '';
  let i = 0;
  while (i < s.length) {
    const ch = s[i] as string;
    if (allowed.has(ch)) {
      out += ch;
      i++;
    } else if (ch === '%') {
      const d1 = s[i + 1];
      const d2 = s[i + 2];
      const v1 = hexValue(d1);
      const v2 = hexValue(d2);
      if (i + 2 >= s.length || v1 < 0 || v2 < 0) {
        out += '%25';
        i++;
        continue;
      }
      const value = v1 * 16 + v2;
      const decoded = String.fromCharCode(value);
      if (value < 127 && UNRESERVED.has(decoded)) out += decoded;
      else out += `%${(d1 as string).toUpperCase()}${(d2 as string).toUpperCase()}`;
      i += 3;
    } else if (ch === '\\' && replaceBackslash) {
      out += '/';
      i++;
    } else {
      const cp = s.codePointAt(i) as number; // pairs surrogates; a lone one is its own code point
      out += escapeCodePoint(cp);
      i += cp > 0xffff ? 2 : 1;
    }
  }
  return out;
}

/** Dart `_removeDotSegments`. */
function removeDotSegments(path: string): string {
  const output: string[] = [];
  let appendSlash = false;
  for (const segment of path.split('/')) {
    appendSlash = false;
    if (segment === '..') {
      if (output.length > 0) {
        output.pop();
        if (output.length === 0) output.push('');
      }
      appendSlash = true;
    } else if (segment === '.') {
      appendSlash = true;
    } else {
      output.push(segment);
    }
  }
  if (appendSlash) output.push('');
  return output.join('/');
}

/**
 * The URL `http.get(Uri.parse(spec))` requests: `scheme://authority` + normalised path +
 * normalised query when the spec has a `?` before any `#`. The fragment is dropped.
 */
export function dartUriRequestUrl(spec: string): string {
  const m = /^([A-Za-z][A-Za-z0-9+.-]*):\/\/([^/?#]*)([\s\S]*)$/.exec(spec);
  if (!m) throw new Error(`Invalid URI: ${spec}`);
  const [, scheme, authority, rest] = m as unknown as [string, string, string, string];
  const hashAt = rest.indexOf('#');
  const noFragment = hashAt < 0 ? rest : rest.slice(0, hashAt);
  const queryAt = noFragment.indexOf('?');
  const rawPath = queryAt < 0 ? noFragment : noFragment.slice(0, queryAt);
  const path = removeDotSegments(normalizeComponent(rawPath, PATH_CHARS, true));
  let url = `${scheme.toLowerCase()}://${authority}${path}`;
  if (queryAt >= 0)
    url += `?${normalizeComponent(noFragment.slice(queryAt + 1), QUERY_CHARS, false)}`;
  return url;
}
