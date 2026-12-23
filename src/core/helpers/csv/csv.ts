// Port of the parts of the Dart `csv` package, version 8.0.0 (lib/src/csv_decoder.dart,
// csv_encoder.dart), that Openreads uses:
//   Csv(autoDetect: false).decode(text)                     (Goodreads, StoryGraph, BookWyrm)
//   Csv(fieldDelimiter: d, autoDetect: false).decode(text)  (Openreads CSV, d is ',' or ';')
//   Csv().encode(rows)                                      (CSV export)
// Ported from the package source (read from a scratch copy of the pub.dev archive) and pinned by
// tests/core/csv.test.ts. Not ported: delimiter auto-detection and `sep=` hints (Openreads never
// uses them), header parsing, dynamic typing, field transforms, multi-character delimiters and
// quote modes other than "necessary".
//
// Behaviour that matters to callers:
// - Every decoded field is a string. Nothing becomes a number or boolean (`dynamicTyping` is off),
//   so ISBNs, ratings and years arrive exactly as written ("007", "9780547928227", "4.5").
// - Rows whose fields are all empty are skipped (`skipEmptyLines`), whatever their delimiters.
// - CRLF, LF and lone CR end a row. A leading U+FEFF is dropped.
// - A quote starts a quoted field only at the very start of a field. Inside quotes `""` is one
//   quote and a quote closes the field only when followed by the delimiter, CR, LF or the end of
//   the input; any other quote inside quotes is kept as a literal character.
// - Quirks of Dart's one-shot `convert` (it feeds the whole input as one non-final chunk, then
//   closes), kept on purpose: an odd number of quote characters at the very end of the input, or a
//   single trailing CR, is held back and never emitted. For a quoted last field this changes
//   nothing; for an unquoted last field ending in `"` (e.g. `...,5"` without a newline) the final
//   quote is lost.
// - The encoder has no trailing line break, joins rows with CRLF, and quotes a field only when it
//   contains the delimiter, a quote, CR or LF, or starts or ends with a space.

export interface CsvDecodeOptions {
  /** Single character; Dart's default is ','. */
  fieldDelimiter?: string;
}

const BOM = String.fromCharCode(0xfeff); // U+FEFF
const QUOTE = '"';
const QUOTE_CODE = 34;
const NL = 10;
const CR = 13;

export interface CsvRecords {
  rows: string[][];
  /** Per row, the number a spreadsheet shows: the first record is 1, blank ones count too. */
  numbers: number[];
  /** The record in which a quote opened that is never closed; null when every one is. */
  openQuote: number | null;
}

/** Dart `Csv(fieldDelimiter: d, autoDetect: false).decode(input)`. */
export function decodeCsv(input: string, options: CsvDecodeOptions = {}): string[][] {
  return decodeCsvRecords(input, options).rows;
}

/** `decodeCsv`, and what Bookshelf says about the file beside its rows. */
export function decodeCsvRecords(input: string, options: CsvDecodeOptions = {}): CsvRecords {
  const delimiter = options.fieldDelimiter ?? ',';
  if (delimiter.length !== 1) throw new Error('decodeCsv: only single-character delimiters');
  if (input.length === 0) return { rows: [], numbers: [], openQuote: null };

  const delimCode = delimiter.charCodeAt(0);
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let buffer = '';
  let inQuotes = false;
  const numbers: number[] = [];
  let record = 1;
  let quoteOpenedIn = 1;

  const finalizeRow = (): void => {
    if (currentRow.some((f) => f !== '')) {
      rows.push(currentRow);
      numbers.push(record);
    }
    record++;
    currentRow = [];
  };

  // Dart: sink.add(input) is processed as one chunk with isLast == false.
  let start = 0;
  let end = input.length;
  if (input.startsWith(BOM, start)) start += 1;

  // Dart holds back (and, in one-shot `convert`, never emits) a trailing odd run of quote
  // characters' last quote, or else a trailing CR.
  if (end > start) {
    let trailingQuotes = 0;
    for (let i = end - 1; i >= start; i--) {
      if (input.charCodeAt(i) === QUOTE_CODE) trailingQuotes++;
      else break;
    }
    if (trailingQuotes % 2 === 1) end--;
    else if (input.charCodeAt(end - 1) === CR) end--;
  }

  let anchor = start;
  if (end > start) {
    let i = start;
    while (i < end) {
      const c = input.charCodeAt(i);
      if (inQuotes) {
        if (c === QUOTE_CODE && i + 1 < end && input.charCodeAt(i + 1) === QUOTE_CODE) {
          if (i > anchor) buffer += input.slice(anchor, i);
          buffer += QUOTE;
          i++;
          anchor = i + 1;
        } else if (c === QUOTE_CODE) {
          let closing = false;
          if (i + 1 === end) {
            closing = true;
          } else {
            const next = input.charCodeAt(i + 1);
            if (next === delimCode || next === NL || next === CR) closing = true;
          }
          if (closing) {
            if (i > anchor) buffer += input.slice(anchor, i);
            inQuotes = false;
            anchor = i + 1;
          }
        }
      } else if (c === QUOTE_CODE && buffer === '' && i === anchor) {
        inQuotes = true;
        quoteOpenedIn = record;
        anchor = i + 1;
      } else if (c === delimCode) {
        if (i > anchor) buffer += input.slice(anchor, i);
        currentRow.push(buffer);
        buffer = '';
        anchor = i + 1;
      } else if (c === CR || c === NL) {
        if (i > anchor) buffer += input.slice(anchor, i);
        currentRow.push(buffer);
        buffer = '';
        finalizeRow();
        if (i + 1 < end && c === CR && input.charCodeAt(i + 1) === NL) i++;
        anchor = i + 1;
      }
      i++;
    }
  }

  // A held-back quote closes the last field; at the start of a field it opens one instead.
  const held = end < input.length && input.charCodeAt(end) === QUOTE_CODE;
  const opensField = held && buffer === '' && anchor === end;
  const openQuote = inQuotes ? (held ? null : quoteOpenedIn) : opensField ? record : null;
  if (anchor < end) buffer += input.slice(anchor, end);

  // close(): the held-back character is not added back.
  if (currentRow.length > 0 || buffer !== '') {
    currentRow.push(buffer);
    finalizeRow();
  }
  return { rows, numbers, openQuote };
}

/** Dart `Csv().encode(rows)`: default ',' delimiter, CRLF between rows, no trailing CRLF. */
export function encodeCsv(rows: readonly (readonly (string | null)[])[]): string {
  return rows.map((row) => row.map(encodeField).join(',')).join('\r\n');
}

function encodeField(field: string | null): string {
  if (field === null) return '';
  const needsQuotes =
    field.includes(',') ||
    field.includes('\n') ||
    field.includes('\r') ||
    field.includes(QUOTE) ||
    field.startsWith(' ') ||
    field.endsWith(' ');
  return needsQuotes ? `"${field.replaceAll(QUOTE, '""')}"` : field;
}

/** `utf8.encode(csvString)`. */
export function utf8Bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}
