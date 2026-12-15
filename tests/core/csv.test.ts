import { describe, expect, it } from 'vitest';
import { decodeCsv, encodeCsv } from '../../src/core/helpers/csv/csv';
import {
  dartDoubleToString,
  dartDoubleTryParse,
  dartIntTryParse,
  dartRound,
} from '../../src/core/helpers/csv/dart-number';

// Expectations come from reading csv 8.0.0 (csv_decoder.dart / csv_encoder.dart) and from the
// package's own tests (test/csv_test.dart), restricted to what Openreads uses.

describe('decodeCsv (Csv(autoDetect: false).decode)', () => {
  it('package tests: simple rows, quotes, escapes, empty fields', () => {
    expect(decodeCsv('A,b,c')).toEqual([['A', 'b', 'c']]);
    expect(decodeCsv('A,b,c\nd,E,f')).toEqual([
      ['A', 'b', 'c'],
      ['d', 'E', 'f'],
    ]);
    expect(decodeCsv('A,"B",C')).toEqual([['A', 'B', 'C']]);
    expect(decodeCsv('A,"B,B",C')).toEqual([['A', 'B,B', 'C']]);
    expect(decodeCsv('A,"B\nB",C')).toEqual([['A', 'B\nB', 'C']]);
    expect(decodeCsv('A,"B""B",C')).toEqual([['A', 'B"B', 'C']]);
    expect(decodeCsv('a,b,,,c,d')).toEqual([['a', 'b', '', '', 'c', 'd']]);
    expect(decodeCsv('A,B,C\n').length).toBe(1);
    expect(decodeCsv('a,\tb ,c')).toEqual([['a', '\tb ', 'c']]);
    expect(decodeCsv('A," B  ",C')).toEqual([['A', ' B  ', 'C']]);
    expect(decodeCsv('A,B",C')).toEqual([['A', 'B"', 'C']]);
    expect(decodeCsv('"1","cnonce="""",nc=""""","2"')).toEqual([['1', 'cnonce="",nc=""', '2']]);
  });

  it('does not auto-detect: the default delimiter is a comma', () => {
    expect(decodeCsv('A;B;C')).toEqual([['A;B;C']]);
    expect(decodeCsv('A\tB\tC')).toEqual([['A\tB\tC']]);
  });

  it('honours a given single-character delimiter', () => {
    expect(decodeCsv('A;B,x;"C;D"', { fieldDelimiter: ';' })).toEqual([['A', 'B,x', 'C;D']]);
    expect(() => decodeCsv('a', { fieldDelimiter: '::' })).toThrow();
  });

  it('keeps every field a string: no numbers, booleans or trimming', () => {
    expect(decodeCsv('007,9780547928227,4.50,true, 5 ,1e3')).toEqual([
      ['007', '9780547928227', '4.50', 'true', ' 5 ', '1e3'],
    ]);
  });

  it('empty input gives no rows; a lone BOM too', () => {
    expect(decodeCsv('')).toEqual([]);
    expect(decodeCsv('\u{feff}')).toEqual([]);
  });

  it('drops a leading BOM (and only a leading one)', () => {
    expect(decodeCsv('\u{feff}title,author\nx,y')).toEqual([
      ['title', 'author'],
      ['x', 'y'],
    ]);
    expect(decodeCsv('a,\u{feff}b')).toEqual([['a', '\u{feff}b']]);
  });

  it('CRLF, LF and lone CR all end a row', () => {
    const rows = [
      ['a', 'b'],
      ['c', 'd'],
      ['e', 'f'],
    ];
    expect(decodeCsv('a,b\r\nc,d\r\ne,f')).toEqual(rows);
    expect(decodeCsv('a,b\nc,d\ne,f')).toEqual(rows);
    expect(decodeCsv('a,b\rc,d\re,f')).toEqual(rows);
    expect(decodeCsv('a,b\r\nc,d\ne,f\r')).toEqual(rows);
    expect(decodeCsv('a,b\r\nc,d\ne,f\r\n')).toEqual(rows);
  });

  it('keeps CR and LF inside quoted fields', () => {
    expect(decodeCsv('"a\r\nb",c\r\n"d\ne",f')).toEqual([
      ['a\r\nb', 'c'],
      ['d\ne', 'f'],
    ]);
  });

  it('skips rows whose fields are all empty (skipEmptyLines), also ",,,"', () => {
    expect(decodeCsv('a,b\n\n,,\n""\nc,d\n\n')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(decodeCsv('a,b\n"",""\nc,d')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(decodeCsv('\n\n')).toEqual([]);
    expect(decodeCsv('a,b\n, \n')).toEqual([
      ['a', 'b'],
      ['', ' '],
    ]);
  });

  it('a quote only opens a quoted field at the start of a field', () => {
    expect(decodeCsv('a"b,c')).toEqual([['a"b', 'c']]);
    expect(decodeCsv('a, "b",c')).toEqual([['a', ' "b"', 'c']]);
  });

  it('a quote inside quotes closes only before a delimiter, newline or the end', () => {
    // The quote after ab is followed by c: it stays in the field, which then runs to the end.
    expect(decodeCsv('"ab"c,d\ne,f')).toEqual([['ab"c,d\ne,f']]);
    expect(decodeCsv('"ab",c\r\n"d"\r\n')).toEqual([['ab', 'c'], ['d']]);
    expect(decodeCsv('"a""",b')).toEqual([['a"', 'b']]);
    expect(decodeCsv('"",x')).toEqual([['', 'x']]);
  });

  it('an unterminated quoted field takes the rest of the input', () => {
    expect(decodeCsv('a,"b,c\nd')).toEqual([['a', 'b,c\nd']]);
  });

  it('rows may have different lengths', () => {
    expect(decodeCsv('a,b,c\nd\ne,f')).toEqual([['a', 'b', 'c'], ['d'], ['e', 'f']]);
  });

  describe('quirks of the one-shot convert (the last character is held back)', () => {
    it('a final quoted field is unaffected', () => {
      expect(decodeCsv('a,"b"')).toEqual([['a', 'b']]);
      expect(decodeCsv('a,"b c"')).toEqual([['a', 'b c']]);
      expect(decodeCsv('a,"b"""')).toEqual([['a', 'b"']]);
      expect(decodeCsv('a,""')).toEqual([['a', '']]);
      expect(decodeCsv('a,""""')).toEqual([['a', '"']]);
    });

    it('a final unquoted field ending in an odd number of quotes loses the last one', () => {
      expect(decodeCsv('a,5"')).toEqual([['a', '5']]);
      expect(decodeCsv('a,5"""')).toEqual([['a', '5""']]);
      expect(decodeCsv('a,5""')).toEqual([['a', '5""']]);
      // With a line break after it nothing is lost.
      expect(decodeCsv('a,5"\n')).toEqual([['a', '5"']]);
    });

    it('a lone trailing CR just ends the row', () => {
      expect(decodeCsv('a,b\r')).toEqual([['a', 'b']]);
      expect(decodeCsv('a,\r')).toEqual([['a', '']]);
    });

    it('a lone quote after a delimiter or on its own gives nothing or an empty field', () => {
      expect(decodeCsv('"')).toEqual([]);
      expect(decodeCsv('a,"')).toEqual([['a', '']]);
    });
  });
});

describe('encodeCsv (Csv().encode)', () => {
  it('package tests', () => {
    expect(encodeCsv([['A', 'b', 'c']])).toBe('A,b,c');
    expect(
      encodeCsv([
        ['A', 'b', 'c'],
        ['d', 'E', 'f'],
      ]),
    ).toBe('A,b,c\r\nd,E,f');
    expect(encodeCsv([['A', 'B,B', 'C']])).toBe('A,"B,B",C');
    expect(encodeCsv([['A', 'B\nB', 'C']])).toBe('A,"B\nB",C');
    expect(encodeCsv([['A', 'B"B', 'C']])).toBe('A,"B""B",C');
  });

  it('no output for no rows; no trailing line break', () => {
    expect(encodeCsv([])).toBe('');
    expect(encodeCsv([['a']])).toBe('a');
    expect(encodeCsv([[], ['a']])).toBe('\r\na');
  });

  it('quotes for delimiter, quote, CR, LF, and leading or trailing space only', () => {
    expect(encodeCsv([['a b', ' a', 'a ', 'a\rb', 'a\r\nb', ' ', '', 'a;b', "a'b", 'a\tb']])).toBe(
      'a b," a","a ","a\rb","a\r\nb"," ",,a;b,a\'b,a\tb',
    );
    expect(encodeCsv([['"', '""', 'a"b"']])).toBe('"""","""""","a""b"""');
  });

  it('null becomes an empty field', () => {
    expect(encodeCsv([['a', null, 'b']])).toBe('a,,b');
  });

  it('round-trips awkward text through decode (when it is not held back)', () => {
    const rows = [
      ['title', 'notes'],
      ['He said "hi", then left', 'line1\r\nline2'],
      [' padded ', '9780547928227'],
      ['', 'x'],
    ];
    expect(decodeCsv(encodeCsv(rows))).toEqual(rows);
  });
});

describe('Dart number helpers', () => {
  it('double.tryParse', () => {
    const ok: [string, number][] = [
      ['4', 4],
      ['4.5', 4.5],
      ['4.50', 4.5],
      ['0.', 0],
      ['.5', 0.5],
      ['-1.e3', -1000],
      ['1234E+7', 12340000000],
      ['+.12e-9', 1.2e-10],
      ['+3', 3],
      ['-0', -0],
      [' 3.14 ', 3.14],
      [' 3 ', 3],
      ['007', 7],
      ['Infinity', Infinity],
      ['-Infinity', -Infinity],
    ];
    for (const [s, n] of ok) expect(dartDoubleTryParse(s)).toBe(n);
    expect(dartDoubleTryParse('NaN')).toBeNaN();
    for (const s of [
      '',
      ' ',
      '.',
      'e5',
      '1e',
      '1,5',
      '0x10',
      '1_0',
      '4/5',
      'abc',
      '4.5.1',
      '--1',
      '+',
    ]) {
      expect(dartDoubleTryParse(s)).toBeNull();
    }
  });

  it('int.tryParse', () => {
    expect(dartIntTryParse('12')).toBe(12);
    expect(dartIntTryParse('-12')).toBe(-12);
    expect(dartIntTryParse('+12')).toBe(12);
    expect(dartIntTryParse('007')).toBe(7);
    expect(dartIntTryParse('0x1F')).toBe(31);
    expect(dartIntTryParse('-0x10')).toBe(-16);
    for (const s of ['', ' 12', '12 ', '1.0', '1e3', '12a', '--1', '0x', '0xG', '٣']) {
      expect(dartIntTryParse(s)).toBeNull();
    }
    expect(dartIntTryParse('9223372036854775808')).toBeNull(); // beyond int64
    expect(dartIntTryParse('-9223372036854775808')).toBeNull(); // int64 minimum: beyond 2^53
    expect(dartIntTryParse('0xFFFFFFFFFFFFFFFF')).toBe(-1); // unsigned hex wraps
    expect(dartIntTryParse('0x10000000000000000')).toBeNull();
  });

  it('int.tryParse: values outside the exactly representable range are unparseable', () => {
    expect(dartIntTryParse('9007199254740991')).toBe(Number.MAX_SAFE_INTEGER); // 2^53 - 1
    expect(dartIntTryParse('9007199254740992')).toBeNull(); // 2^53
    expect(dartIntTryParse('9007199254740993')).toBeNull(); // 2^53 + 1 would round to 2^53
    expect(dartIntTryParse('+9007199254740991')).toBe(Number.MAX_SAFE_INTEGER);
    expect(dartIntTryParse('-9007199254740991')).toBe(Number.MIN_SAFE_INTEGER);
    expect(dartIntTryParse('-9007199254740992')).toBeNull();
    expect(dartIntTryParse('-9007199254740993')).toBeNull();
    expect(dartIntTryParse('0x1FFFFFFFFFFFFF')).toBe(Number.MAX_SAFE_INTEGER);
    expect(dartIntTryParse('0x20000000000000')).toBeNull();
    expect(dartIntTryParse('00000000000000009007199254740991')).toBe(Number.MAX_SAFE_INTEGER);
    // unsigned hex wrapping to a small negative number is still exact
    expect(dartIntTryParse('0xFFFFFFFFFFFFFFFF')).toBe(-1);
    expect(dartIntTryParse('0x8000000000000000')).toBeNull(); // int64 minimum
  });

  it('double.round() is half away from zero and throws for NaN/Infinity', () => {
    expect(dartRound(0.5)).toBe(1);
    expect(dartRound(1.5)).toBe(2);
    expect(dartRound(2.5)).toBe(3);
    expect(dartRound(-0.5)).toBe(-1);
    expect(dartRound(-2.5)).toBe(-3);
    expect(dartRound(0.49999999999999994)).toBe(0);
    expect(dartRound(-0.4)).toBe(0);
    expect(Object.is(dartRound(-0.4), 0)).toBe(true);
    expect(() => dartRound(NaN)).toThrow();
    expect(() => dartRound(Infinity)).toThrow();
  });

  it('double.toString() keeps ".0" on whole numbers', () => {
    expect(dartDoubleToString(5)).toBe('5.0');
    expect(dartDoubleToString(0)).toBe('0.0');
    expect(dartDoubleToString(4.5)).toBe('4.5');
    expect(dartDoubleToString(0.7)).toBe('0.7');
    expect(dartDoubleToString(2.3)).toBe('2.3');
    expect(dartDoubleToString(-1)).toBe('-1.0');
    expect(dartDoubleToString(1e21)).toBe('1e+21');
    expect(dartDoubleToString(1e-7)).toBe('1e-7');
  });
});
