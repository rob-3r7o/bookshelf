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

describe('htmlFragmentTextFallback known limits', () => {
  it('leaves named entities outside its table undecoded', () => {
    expect(htmlFragmentTextFallback('&Omega;')).toBe('&Omega;'); // the DOM path gives U+03A9
    expect(htmlFragmentText('&Omega;')).toBe('Ω');
  });
});
