// @vitest-environment jsdom
// The descriptions of Apple and Open Library as plain text (made-up texts of the same shapes as
// the real answers; no publisher's words). With jsdom the browser's parser is used; without a DOM,
// as in a worker, the tokenizer of html-text.ts: both must give the same.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { htmlDescription, markdownDescription } from '../../../src/logic/discover/description-text';

describe.each(['the browser', 'without a DOM'])('htmlDescription (Apple), %s', (parser) => {
  beforeEach(() => {
    if (parser !== 'the browser') vi.stubGlobal('DOMParser', undefined);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('turns the markup into paragraphs', () => {
    expect(
      htmlDescription(
        '<b>A #1 <i>Example Times </i>bestseller.</b><br /><br />\n     When Ada finds the map&#xa0;-&#xa0;and ' +
          'the key &#39;under&#39; the floor, the town stops.<br />Nobody speaks.<br/><br/><br/>“Quiet.” ' +
          '—<i>Weekly</i>',
      ),
    ).toBe(
      "A #1 Example Times bestseller.\n\nWhen Ada finds the map - and the key 'under' the floor, " +
        'the town stops.\nNobody speaks.\n\n“Quiet.” —Weekly',
    );
  });

  it('keeps paragraphs and lists of other markup, and no tag or script', () => {
    const text = htmlDescription(
      '<p>One &amp; two</p>\n<p>Then:</p><ul>\n<li>bread</li><li>salt</li></ul><div class="x">After<script>alert(1)</script></div>' +
        '<font size="3">end</font> <a href="javascript:alert(2)">link</a>',
    );
    expect(text).toBe('One & two\n\nThen:\n\n• bread\n• salt\n\nAfter\n\nend link');
  });

  it('keeps newlines of a text without markup, and a lone "<" is a character', () => {
    expect(htmlDescription('First line.\n\nSecond: 2 < 3, and a <3 too.')).toBe(
      'First line.\n\nSecond: 2 < 3, and a <3 too.',
    );
    expect(htmlDescription('Fish &amp; <3 chips')).toBe('Fish & <3 chips');
  });

  it('drops any tag, also one that nobody expects', () => {
    expect(htmlDescription('<mark>Marked</mark> and <x-y data-a="1">custom</x-y>.')).toBe(
      'Marked and custom.',
    );
  });

  it('has nothing for nothing but markup, and no more than the form holds', () => {
    expect(htmlDescription('<br /><br />  <p>&nbsp;</p>')).toBe('');
    const long = htmlDescription(`<b>${'word '.repeat(20_000)}</b>`);
    expect(long.length).toBeLessThanOrEqual(50_000);
    expect(htmlDescription(`${'x'.repeat(49_999)}\u{1F600}`)).toBe('x'.repeat(49_999));
  });
});

describe('markdownDescription (Open Library)', () => {
  it('keeps plain text and its paragraphs', () => {
    expect(markdownDescription('One.\r\n\r\nTwo, with "quotes" and 5 * 3.\r\n')).toBe(
      'One.\n\nTwo, with "quotes" and 5 * 3.',
    );
  });

  it('drops the lists of other books and the rules before them', () => {
    expect(
      markdownDescription(
        'The story.\r\n\r\n---\r\n\r\n**Contains**\r\n\r\n- [Book One \\[1/2\\]](https://openlibrary.org/works/OL1W)',
      ),
    ).toBe('The story.');
    expect(
      markdownDescription(
        'The story.\r\n\r\n----------\r\nAlso contained in:\r\n\r\n- [Three Novels](https://openlibrary.org/works/OL2W)',
      ),
    ).toBe('The story.');
    expect(markdownDescription('A.\n\nContained in: [X](https://example.org/x)')).toBe('A.');
    // In a sentence the words are just words.
    expect(markdownDescription('The box contains a key.')).toBe('The box contains a key.');
  });

  it('drops "see also" and a line that only links to the source', () => {
    expect(markdownDescription('A map.\n\nSee also:\n- [Two](https://example.org/2)')).toBe(
      'A map.',
    );
    expect(markdownDescription('A map.\n\n**See also:** the next one')).toBe('A map.');
    expect(markdownDescription('A map.\n\n[Source](https://example.org/s)')).toBe('A map.');
    expect(markdownDescription('A map.\n\n[Wikipedia][1]\n\n[1]: https://example.org/w')).toBe(
      'A map.',
    );
    expect(markdownDescription('You will see also how it ends.')).toBe(
      'You will see also how it ends.',
    );
  });

  it('drops the notes of sources and the addresses of reference links', () => {
    expect(
      markdownDescription(
        'A map. ([source][1])\r\n\r\nA key. ([Wikipedia](https://en.wikipedia.org/wiki/A_(novel)))' +
          '\r\n\r\n[1]: https://example.org/one\r\n',
      ),
    ).toBe('A map.\n\nA key.');
    expect(markdownDescription('A map.\n\n(Source: publisher)')).toBe('A map.');
    expect(markdownDescription('A map.\n\nSource: [the publisher](https://example.org)')).toBe(
      'A map.',
    );
  });

  it('keeps the words of links, emphasis, headings and quotes, not their marks', () => {
    expect(
      markdownDescription(
        '## About\n\n> *The Salt Crown* is by [Mira](https://example.org/m) and [Ada][2], a ' +
          '**great** __tale__ of the _sea_.\n\n![cover](https://example.org/c.jpg)\\--from the jacket\n' +
          '<https://example.org/auto> snake_case_name and 2*3*4 stay.',
      ),
    ).toBe(
      'About\n\nThe Salt Crown is by Mira and Ada, a great tale of the sea.\n\n' +
        '--from the jacket\nsnake_case_name and 2*3*4 stay.',
    );
  });

  it('takes HTML that Open Library has now and then', () => {
    expect(markdownDescription('One<br>two &amp; <i>three</i>')).toBe('One\ntwo & three');
    expect(markdownDescription('')).toBe('');
    expect(markdownDescription('   \r\n---\r\n  ')).toBe('');
  });
});
