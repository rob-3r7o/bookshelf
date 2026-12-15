// Dart `html.parseFragment(text).text` (package:html 0.15.7, which Openreads' StoryGraph import
// uses to clean reviews): the HTML is parsed as a fragment inside a `<div>`, and the result is the
// concatenation of all descendant text nodes (comments and tags are dropped, entities decoded).
//
// In a browser (anything with `DOMParser`) the same fragment algorithm runs in an inert document:
// no script runs and nothing is loaded. Text inside `<template>` is included, as the Dart package
// does (it keeps template children as ordinary children). Without a DOM (Node, workers) a small
// tokenizer is used instead (`htmlFragmentTextFallback`), with a complete entity decoder, so both
// paths give the same text for the same input. Deviations of the fallback, all for markup that does
// not occur in real StoryGraph reviews:
// - tree-builder effects on text are not modelled (foster parenting of text in tables, the
//   newline dropped after `<pre>`/`<textarea>`, foreign-content CDATA);
// - an unterminated tag at the end of the input is dropped, as the HTML tokenizer does.

import { decodeHTML } from 'entities/decode';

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

/**
 * Character references in text (not attribute values) per the WHATWG tokenizer: all 2231 named
 * references, the legacy ones also without a semicolon, numeric references with the windows-1252
 * and U+FFFD replacements. This is `entities`' `decodeHTML`, the decoder parse5 uses.
 */
const decodeEntities = decodeHTML;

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
