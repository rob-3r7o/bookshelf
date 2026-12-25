// The descriptions of Apple (HTML) and Open Library (plain text, now and then a little Markdown with
// lists of links) as plain text with paragraphs. No Dart counterpart.
import { htmlFragmentText } from '../../core/helpers/html-text';
import { FORM_LIMITS } from '../open-library/form-limits';

/** The tags that make a text of Open Library HTML; a "<" before anything else is just that. */
const TAG =
  /<\/?(?:a|b|i|u|p|br|hr|em|ul|ol|li|div|span|font|h[1-6]|sup|sub|small|big|strong|cite|blockquote)\b[^<>]*>/i;
/** Apple's texts are HTML, whatever the tag. */
const ANY_TAG = /<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/i;
const ENTITY = /&(?:#\d{1,7}|#x[\da-f]{1,6}|[a-z][a-z0-9]{1,31});/i;

/** HTML as plain text: `br` ends a line, other blocks a paragraph, list items start with a dot. */
function fromHtml(html: string, tag: RegExp): string {
  const tagged = tag.test(html);
  if (!tagged && !ENTITY.test(html)) return html;
  const source = tagged
    ? html.replace(/\s+/g, ' ') // the layout of the source means nothing in HTML
    : html.replace(/</g, '&lt;');
  return htmlFragmentText(
    source
      .replace(/<(script|style)\b[^<>]*>[\s\S]*?<\/\1\s*>/gi, '')
      .replace(/<br\b[^<>]*>/gi, '\n')
      .replace(/<li\b[^<>]*>/gi, '\n• ')
      .replace(/<\/?(?:p|div|ul|ol|hr|h[1-6]|blockquote)\b[^<>]*>/gi, '\n\n'),
  );
}

/** One space between words, one empty line between paragraphs, no more than the form holds. */
function tidy(text: string): string {
  let tidied = text
    .replace(/\r\n?|[\u2028\u2029]/g, '\n')
    .replace(/[^\P{Cc}\n\t]/gu, ' ')
    .replace(/[\t \u00a0\u2000-\u200a]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (tidied.length > FORM_LIMITS.description) {
    tidied = tidied
      .slice(0, FORM_LIMITS.description)
      .replace(/[\ud800-\udbff]$/, '')
      .trim();
  }
  return tidied;
}

/** An Apple description. */
export const htmlDescription = (html: string): string => tidy(fromHtml(html, ANY_TAG));

/** Where Open Library lists other books: from here on nothing is about this one. */
const OTHER_BOOKS =
  /^[ \t]*(?:#{1,6}[ \t]*)?(?:\*\*|__|\*|_)?(?:also contained in|contained in|contains|see also)(?:\*\*|__|\*|_)?[ \t]*(?::|$)/im;
/** A link: `[text](address)` or `[text][3]`. */
const LINK = /\[((?:\\.|[^[\]\\\n])*)\](?:\((?:[^()\n]|\([^()\n]*\))*\)|\[[^[\]\n]*\])/g;
/** "([source][1])", "([Wikipedia](…))", "(Source: …)". */
const SOURCE_NOTE =
  /\(\s*\[[^[\]\n]*(?:source|wikipedia|goodreads|publisher|cover)[^[\]\n]*\](?:\((?:[^()\n]|\([^()\n]*\))*\)|\[[^[\]\n]*\])\s*\)|\(\s*source\s*:(?:[^()\n]|\([^()\n]*\))*\)/gi;

/** An Open Library description. */
export function markdownDescription(markdown: string): string {
  let text = markdown.replace(/\r\n?/g, '\n');
  const others = OTHER_BOOKS.exec(text);
  if (others) text = text.slice(0, others.index);
  text = text
    // The addresses that reference links point to, and lines that only name a source.
    .replace(/^[ \t]{0,3}\[[^[\]\n]+\]:[ \t]*\S.*$/gm, '')
    .replace(/^[ \t]*(?:\*\*)?sources?[ \t]*:.*(?:\]\(|\]\[|https?:\/\/).*$/gim, '')
    // A link alone on its line that only says where the text is from.
    .replace(
      /^[ \t]*\[(?:source|wikipedia|goodreads)[^[\]\n]*\](?:\([^\n]*\)|\[[^\n]*\])[ \t]*$/gim,
      '',
    )
    .replace(SOURCE_NOTE, '')
    .replace(/!\[[^[\]\n]*\]\([^()\n]*\)/g, '')
    .replace(LINK, '$1')
    .replace(/<https?:\/\/[^<>\s]+>/g, '')
    .replace(/^[ \t]*(?:#{1,6}[ \t]+|>[ \t]?)/gm, '')
    // Rules between parts.
    .replace(/^[ \t]*(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/gm, '')
    // Escaped characters are kept aside while the marks of emphasis go.
    .replace(/\\([\\`*_{}[\]()#+\-.!<>~|])/g, (_, c: string) => `\uE000${c.charCodeAt(0)}\uE000`)
    .replace(/\*\*([^\n]+?)\*\*|__([^\n]+?)__/g, '$1$2')
    .replace(/(?<![\p{L}\p{N}*])\*(?![\s*])([^*\n]+?)(?<![\s*])\*(?![\p{L}\p{N}*])/gu, '$1')
    .replace(/(?<![\p{L}\p{N}_])_(?![\s_])([^_\n]+?)(?<![\s_])_(?![\p{L}\p{N}_])/gu, '$1')
    .replace(/\uE000(\d+)\uE000/g, (_, code: string) => String.fromCharCode(Number(code)));
  return tidy(fromHtml(text, TAG));
}
