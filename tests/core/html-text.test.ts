// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { htmlFragmentText, htmlFragmentTextFallback } from '../../src/core/helpers/html-text';

// `parseFragment(html).text` of package:html: tags and comments dropped, entities decoded, all
// descendant text concatenated. The jsdom environment provides DOMParser, so htmlFragmentText runs
// the browser path here; the fallback (used without a DOM) is checked against it.

const CASES: [string, string][] = [
  ['', ''],
  ['plain text', 'plain text'],
  ['<p>Spice &amp; sand.</p>', 'Spice & sand.'],
  ['<div>Wonderful book.</div>', 'Wonderful book.'],
  ['a<br>b<br/>c<BR />d', 'abcd'],
  ['<b>bold</b> and <i>italic</i>', 'bold and italic'],
  ['<a href="http://x.example/?a=1&b=2" title="a > b">link</a>', 'link'],
  ["<a title='it''s'>x</a>", 'x'],
  ['<img src="x.png" alt="pic">after', 'after'],
  ['x<!-- hidden -->y', 'xy'],
  ['x<!---->y<!-- -- -->z', 'xyz'],
  ['x<!-->y', 'xy'],
  ['&lt;tag&gt; &quot;q&quot; &#39;s&#39; &#x41;&#66;', '<tag> "q" \'s\' AB'],
  ['5 < 6 and 7 > 3', '5 < 6 and 7 > 3'],
  ['a <3 b', 'a <3 b'],
  ['I &lt;3 you', 'I <3 you'],
  ['AT&T and R&D', 'AT&T and R&D'],
  ['fish &amp chips', 'fish & chips'],
  ['&copy; 2024 &mdash; &hellip;', '© 2024 — …'],
  ['caf&eacute; &Eacute;t&eacute; na&iuml;ve', 'café Été naïve'],
  ['&nbsp;x&nbsp;', ' x '],
  ['&#0; &#x110000; &#xD800; &#150;', '� � � –'],
  ['&unknownentity; &zzz', '&unknownentity; &zzz'],
  ['line1\r\nline2\rline3', 'line1\nline2\nline3'],
  ['<script>var a = "<b>";</script>after', 'var a = "<b>";after'],
  ['<style>p { color: red }</style>x', 'p { color: red }x'],
  ['<textarea>1 &amp; 2 <b></textarea>z', '1 & 2 <b>z'],
  ['<title>T &amp; U</title>v', 'T & Uv'],
  ['</p>stray end tags</div>', 'stray end tags'],
  ['<unclosed', ''],
  ['text<unclosed attr="x', 'text'],
  ['<?php echo 1 ?>tail', 'tail'],
  ['<!DOCTYPE html>doc', 'doc'],
  ['</ 3>x', 'x'],
  ['<ul><li>one<li>two</ul>', 'onetwo'],
  ['<p>one<p>two', 'onetwo'],
  ['日本語 <b>テスト</b> 🙂', '日本語 テスト 🙂'],
  // Named references: a representative sample of the WHATWG table (decodeHTML covers all of it).
  ['&Omega; &omega; &hearts; &rarr; &euro; &alpha;', 'Ω ω ♥ → € α'],
  ['&NotEqualTilde;', '\u2242\u0338'],
  ['&CounterClockwiseContourIntegral; &fjlig;', '\u2233 fj'],
  ['&notin; &NotSubset;', '\u2209 \u2282\u20d2'],
  // Legacy references work without a semicolon in text; others do not.
  ['&amp &lt &gt &quot &nbsp', '& < > " \u00a0'],
  ['&ampfoo &amp;amp', '&foo &amp'],
  ['&notit; &notin', '\u00acit; \u00acin'],
  ['&eacute &Eacute', '\u00e9 \u00c9'],
  ['&hearts &Omega &rarr', '&hearts &Omega &rarr'],
  ['&amp;lt; &amp;amp;', '&lt; &amp;'],
  ['&;  &#;  &#x;  &#xZ;  & &&', '&;  &#;  &#x;  &#xZ;  & &&'],
  // Numeric references, with and without the semicolon.
  ['&#128; &#x80; &#159; &#150;', '\u20ac \u20ac \u0178 \u2013'],
  ['&#x41 &#65 &#X42;', 'A A B'],
  ['&#1; &#x7f; &#xFDD0;', '\u0001 \u007f \ufdd0'],
  ['&#1114111; &#x10FFFF;', '\u{10ffff} \u{10ffff}'],
  ['&#x110000; &#xFFFFFFFF; &#99999999999999;', '\ufffd \ufffd \ufffd'],
  ['&#xDFFF; &#55357;', '\ufffd \ufffd'],
  ['&#00000065;', 'A'],
];

describe('htmlFragmentText', () => {
  it('uses the DOM path in jsdom', () => {
    expect(typeof DOMParser).toBe('function');
  });

  it.each(CASES)('%j -> %j', (input, expected) => {
    expect(htmlFragmentText(input)).toBe(expected);
  });

  it('the no-DOM fallback gives the same text on the same inputs', () => {
    for (const [input, expected] of CASES) {
      expect(htmlFragmentTextFallback(input), input).toBe(expected);
    }
  });

  it('text inside <template> is kept (package:html keeps template children)', () => {
    expect(htmlFragmentText('a<template>t<b>u</b></template>b')).toBe('atub');
  });

  it('does not run scripts or load resources, and leaves no state between calls', () => {
    (globalThis as { __pwned?: boolean }).__pwned = false;
    expect(htmlFragmentText('<img src=x onerror="globalThis.__pwned=true">x')).toBe('x');
    expect((globalThis as { __pwned?: boolean }).__pwned).toBe(false);
    expect(htmlFragmentText('first')).toBe('first');
    expect(htmlFragmentText('second')).toBe('second');
  });
});
