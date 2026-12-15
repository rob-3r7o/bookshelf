// Port of the checks in openreads/lib/ui/barcode_scanner_screen/barcode_scanner_screen.dart.
// The Dart screen relies on the decoder's validity check (EAN-13 check digit) and then
// requires the 978/979 prefix, because other EAN-13 codes are ordinary products.

/** True when `digits` is 13 digits whose last digit is the correct EAN-13 check digit. */
export function isValidEan13(digits: string): boolean {
  if (!/^\d{13}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(digits[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10 === Number(digits[12]);
}

/** Returns the ISBN-13 when `text` is a valid EAN-13 starting with 978 or 979, else null. */
export function acceptScannedCode(text: string): string | null {
  if (!isValidEan13(text)) return null;
  return text.startsWith('978') || text.startsWith('979') ? text : null;
}
