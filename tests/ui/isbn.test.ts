import { describe, expect, it } from 'vitest';
import { acceptScannedCode, isValidEan13 } from '../../src/ui/barcode-scanner-screen/isbn';

describe('acceptScannedCode', () => {
  it('accepts valid ISBN-13 with 978 and 979 prefixes', () => {
    expect(acceptScannedCode('9780306406157')).toBe('9780306406157');
    expect(acceptScannedCode('9783161484100')).toBe('9783161484100');
    expect(acceptScannedCode('9791090636071')).toBe('9791090636071');
  });

  it('rejects a wrong check digit', () => {
    expect(acceptScannedCode('9780306406158')).toBeNull();
    expect(acceptScannedCode('9791090636072')).toBeNull();
  });

  it('rejects valid EAN-13 that is not a book', () => {
    expect(isValidEan13('4006381333931')).toBe(true);
    expect(acceptScannedCode('4006381333931')).toBeNull();
  });

  it('rejects EAN-8 and UPC-A', () => {
    expect(acceptScannedCode('96385074')).toBeNull();
    expect(acceptScannedCode('036000291452')).toBeNull();
  });

  it('rejects text, ISBN-10 and padded input', () => {
    expect(acceptScannedCode('')).toBeNull();
    expect(acceptScannedCode('hello')).toBeNull();
    expect(acceptScannedCode('0306406152')).toBeNull();
    expect(acceptScannedCode('978-0-306-40615-7')).toBeNull();
    expect(acceptScannedCode(' 9780306406157')).toBeNull();
    expect(acceptScannedCode('978030640615X')).toBeNull();
    expect(acceptScannedCode('97803064061570')).toBeNull();
  });
});
