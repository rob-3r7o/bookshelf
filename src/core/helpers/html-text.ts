// Dart `html.parseFragment(text).text` (package:html 0.15.7, which Openreads' StoryGraph import
// uses to clean reviews): the HTML is parsed as a fragment inside a `<div>`, and the result is the
// concatenation of all descendant text nodes (comments and tags are dropped, entities decoded).
//
// In a browser (anything with `DOMParser`) the same fragment algorithm runs in an inert document:
// no script runs and nothing is loaded. Text inside `<template>` is included, as the Dart package
// does (it keeps template children as ordinary children). Without a DOM (Node, workers) a small
// tokenizer is used instead (`htmlFragmentTextFallback`). Deviations of the fallback, all for
// markup that does not occur in real StoryGraph reviews:
// - only a table of common named entities is decoded (see ENTITIES); other named entities stay
//   as written (they are correctly left alone when the name is unknown, but wrong when the name
//   is a real HTML entity missing from the table);
// - tree-builder effects on text are not modelled (foster parenting of text in tables, the
//   newline dropped after `<pre>`/`<textarea>`, foreign-content CDATA);
// - an unterminated tag at the end of the input is dropped, as the HTML tokenizer does.

let inertDiv: HTMLDivElement | undefined;

/** `parseFragment(html).text`. */
export function htmlFragmentText(html: string): string {
  if (typeof DOMParser === 'undefined') return htmlFragmentTextFallback(html);
  inertDiv ??= new DOMParser().parseFromString('<!doctype html>', 'text/html').createElement('div');
  inertDiv.innerHTML = html;
  const text = collectText(inertDiv);
  inertDiv.textContent = '';
  return text;
}

function collectText(node: Node): string {
  let out = '';
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === 3 /* TEXT_NODE */) {
      out += (child as Text).data;
    } else if (child.nodeType === 1 /* ELEMENT_NODE */) {
      const el = child as Element;
      out += collectText(el instanceof HTMLTemplateElement ? el.content : el);
    }
  }
  return out;
}

// --- fallback tokenizer -------------------------------------------------------------------

/** Elements whose content is raw text (no tags, no entities). */
const RAW_TEXT = new Set(['script', 'style', 'xmp', 'iframe', 'noembed', 'noframes']);
/** Elements whose content is text with entities. */
const RCDATA = new Set(['textarea', 'title']);

/** Named entities decoded by the fallback (name -> text). */
const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  copy: '©',
  reg: '®',
  trade: '™',
  hellip: '…',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
  bull: '•',
  middot: '·',
  deg: '°',
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
  sect: '§',
  para: '¶',
  times: '×',
  divide: '÷',
  plusmn: '±',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  iexcl: '¡',
  iquest: '¿',
  shy: '­',
  szlig: 'ß',
  agrave: 'à',
  aacute: 'á',
  acirc: 'â',
  atilde: 'ã',
  auml: 'ä',
  aring: 'å',
  aelig: 'æ',
  ccedil: 'ç',
  egrave: 'è',
  eacute: 'é',
  ecirc: 'ê',
  euml: 'ë',
  igrave: 'ì',
  iacute: 'í',
  icirc: 'î',
  iuml: 'ï',
  ntilde: 'ñ',
  ograve: 'ò',
  oacute: 'ó',
  ocirc: 'ô',
  otilde: 'õ',
  ouml: 'ö',
  oslash: 'ø',
  ugrave: 'ù',
  uacute: 'ú',
  ucirc: 'û',
  uuml: 'ü',
  yacute: 'ý',
  yuml: 'ÿ',
  Agrave: 'À',
  Aacute: 'Á',
  Acirc: 'Â',
  Atilde: 'Ã',
  Auml: 'Ä',
  Aring: 'Å',
  AElig: 'Æ',
  Ccedil: 'Ç',
  Egrave: 'È',
  Eacute: 'É',
  Ecirc: 'Ê',
  Euml: 'Ë',
  Igrave: 'Ì',
  Iacute: 'Í',
  Icirc: 'Î',
  Iuml: 'Ï',
  Ntilde: 'Ñ',
  Ograve: 'Ò',
  Oacute: 'Ó',
  Ocirc: 'Ô',
  Otilde: 'Õ',
  Ouml: 'Ö',
  Oslash: 'Ø',
  Ugrave: 'Ù',
  Uacute: 'Ú',
  Ucirc: 'Û',
  Uuml: 'Ü',
  Yacute: 'Ý',
};

/** Names HTML also decodes without a terminating semicolon (the legacy set, subset of ENTITIES). */
const LEGACY_NO_SEMICOLON = new Set([
  'amp',
  'lt',
  'gt',
  'quot',
  'nbsp',
  'copy',
  'reg',
  'laquo',
  'raquo',
  'deg',
  'pound',
  'yen',
  'cent',
  'sect',
  'para',
  'times',
  'divide',
  'plusmn',
  'frac12',
  'frac14',
  'frac34',
  'iexcl',
  'iquest',
  'shy',
  'szlig',
  'middot',
  'agrave',
  'aacute',
  'acirc',
  'atilde',
  'auml',
  'aring',
  'aelig',
  'ccedil',
  'egrave',
  'eacute',
  'ecirc',
  'euml',
  'igrave',
  'iacute',
  'icirc',
  'iuml',
  'ntilde',
  'ograve',
  'oacute',
  'ocirc',
  'otilde',
  'ouml',
  'oslash',
  'ugrave',
  'uacute',
  'ucirc',
  'uuml',
  'yacute',
  'yuml',
  'Agrave',
  'Aacute',
  'Acirc',
  'Atilde',
  'Auml',
  'Aring',
  'AElig',
  'Ccedil',
  'Egrave',
  'Eacute',
  'Ecirc',
  'Euml',
  'Igrave',
  'Iacute',
  'Icirc',
  'Iuml',
  'Ntilde',
  'Ograve',
  'Oacute',
  'Ocirc',
  'Otilde',
  'Ouml',
  'Oslash',
  'Ugrave',
  'Uacute',
  'Ucirc',
  'Uuml',
  'Yacute',
]);

/** HTML's replacement of numeric references 0x80-0x9F (the windows-1252 view). */
const WINDOWS_1252: Readonly<Record<number, number>> = {
  0x80: 0x20ac,
  0x82: 0x201a,
  0x83: 0x0192,
  0x84: 0x201e,
  0x85: 0x2026,
  0x86: 0x2020,
  0x87: 0x2021,
  0x88: 0x02c6,
  0x89: 0x2030,
  0x8a: 0x0160,
  0x8b: 0x2039,
  0x8c: 0x0152,
  0x8e: 0x017d,
  0x91: 0x2018,
  0x92: 0x2019,
  0x93: 0x201c,
  0x94: 0x201d,
  0x95: 0x2022,
  0x96: 0x2013,
  0x97: 0x2014,
  0x98: 0x02dc,
  0x99: 0x2122,
  0x9a: 0x0161,
  0x9b: 0x203a,
  0x9c: 0x0153,
  0x9e: 0x017e,
  0x9f: 0x0178,
};

function numericReference(code: number): string {
  if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return '�';
  return String.fromCodePoint(WINDOWS_1252[code] ?? code);
}

/** Decodes character references in text (not attribute values). */
function decodeEntities(s: string): string {
  if (!s.includes('&')) return s;
  return s.replace(
    /&(?:#[xX]([0-9a-fA-F]+);?|#([0-9]+);?|([A-Za-z][A-Za-z0-9]*);?)/g,
    (match, hex: string | undefined, dec: string | undefined, name: string | undefined) => {
      if (hex !== undefined) return numericReference(parseInt(hex, 16));
      if (dec !== undefined) return numericReference(parseInt(dec, 10));
      const n = name as string;
      const hasSemicolon = match.endsWith(';');
      if (hasSemicolon && Object.hasOwn(ENTITIES, n)) return ENTITIES[n] as string;
      // Without a semicolon only legacy names decode, and the longest legacy prefix wins
      // (`&ampfoo` -> `&foo`).
      if (hasSemicolon) return match;
      for (let len = n.length; len >= 2; len--) {
        const prefix = n.slice(0, len);
        if (LEGACY_NO_SEMICOLON.has(prefix)) return (ENTITIES[prefix] as string) + n.slice(len);
      }
      return match;
    },
  );
}

/** The no-DOM implementation of `parseFragment(html).text`; see the file header. */
export function htmlFragmentTextFallback(input: string): string {
  const html = input.replace(/\r\n?/g, '\n');
  let out = '';
  let textStart = 0;
  let i = 0;
  const flush = (end: number): void => {
    if (end > textStart) out += decodeEntities(html.slice(textStart, end));
  };

  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) break;
    const next = html[lt + 1];
    if (next !== undefined && /[A-Za-z]/.test(next)) {
      // Start tag.
      flush(lt);
      const end = tagEnd(html, lt + 1);
      if (end === -1) {
        textStart = html.length; // EOF inside a tag: dropped
        break;
      }
      const name = /^[A-Za-z][^\s/>]*/.exec(html.slice(lt + 1, end))?.[0].toLowerCase() ?? '';
      i = textStart = end + 1;
      if (RAW_TEXT.has(name) || RCDATA.has(name)) {
        const close = new RegExp(`</${name}(?=[\\s/>])`, 'i').exec(html.slice(i));
        const stop = close ? i + close.index : html.length;
        const body = html.slice(i, stop);
        out += RCDATA.has(name) ? decodeEntities(body) : body;
        i = textStart = stop;
      }
    } else if (next === '/') {
      const after = html[lt + 2];
      flush(lt);
      if (after !== undefined && /[A-Za-z]/.test(after)) {
        const end = tagEnd(html, lt + 2);
        i = textStart = end === -1 ? html.length : end + 1;
      } else if (after === '>') {
        i = textStart = lt + 3;
      } else if (after === undefined) {
        out += '</'; // "</" at EOF is text
        i = textStart = html.length;
      } else {
        const end = html.indexOf('>', lt + 2); // bogus comment
        i = textStart = end === -1 ? html.length : end + 1;
      }
    } else if (next === '!') {
      flush(lt);
      if (html.startsWith('<!--', lt)) {
        // Comment ends at "-->" or "--!>"; "<!-->" and "<!--->" are empty comments.
        let end: number;
        if (html.startsWith('<!-->', lt)) end = lt + 5;
        else if (html.startsWith('<!--->', lt)) end = lt + 6;
        else {
          const m = /--!?>/.exec(html.slice(lt + 4));
          end = m ? lt + 4 + m.index + m[0].length : html.length;
        }
        i = textStart = end;
      } else {
        const end = html.indexOf('>', lt + 2); // doctype, CDATA in HTML content, bogus comment
        i = textStart = end === -1 ? html.length : end + 1;
      }
    } else if (next === '?') {
      flush(lt);
      const end = html.indexOf('>', lt + 2);
      i = textStart = end === -1 ? html.length : end + 1;
    } else {
      i = lt + 1; // a literal "<"
    }
  }
  flush(html.length);
  return out;
}

/** Index of the `>` ending the tag whose name starts at `from`, honouring quoted attributes. */
function tagEnd(html: string, from: number): number {
  let quote: string | null = null;
  for (let i = from; i < html.length; i++) {
    const c = html[i] as string;
    if (quote !== null) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      // Quotes only open an attribute value right after "=" (ignoring spaces).
      if (/=\s*$/.test(html.slice(from, i))) quote = c;
    } else if (c === '>') {
      return i;
    }
  }
  return -1;
}
