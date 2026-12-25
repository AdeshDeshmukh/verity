export const numberError = 'Use finite numbers that retain their decimal value, safe integers and positive zero. Choose Text for exact digits.';

export class EvidenceValueError extends Error {}

export const storageError = 'Use valid Unicode, at most 48 nested levels and JSON keys without null bytes or reserved names __proto__ or _bsontype.';

// Check the original input before validation can drop object fields, or
// BSON encoding can substitute the Unicode replacement character.
export function fitsStorage(value: unknown, remaining = 48): boolean {
  if (remaining < 0) return false;
  if (typeof value === 'string') return !/[\uD800-\uDFFF]/u.test(value);
  if (!value || typeof value !== 'object') return true;
  return Object.entries(value).every(([key, item]) =>
    key !== '__proto__' && key !== '_bsontype' && !key.includes('\0') && fitsStorage(key) && fitsStorage(item, remaining - 1));
}

// The schema also checks numbers supplied directly to the comparison engine.
export function hasSafeNumbers(value: unknown): boolean {
  if (typeof value === 'number') {
    return Number.isFinite(value) && !Object.is(value, -0) &&
      (!Number.isInteger(value) || Number.isSafeInteger(value));
  }
  if (value && typeof value === 'object') return Object.values(value).every(hasSafeNumbers);
  return true;
}

// Compare decimal digits and scale without converting the significand to a
// Number. For example, 0.10 and 1e-1 both represent 1 × 10^-1.
function normalizedDecimal(token: string) {
  const sign = token.startsWith('-') ? '-' : '';
  const [mantissa, exponent = '0'] = token.slice(sign.length).split(/[eE]/);
  const [whole, fraction = ''] = mantissa.split('.');
  const digits = (whole + fraction).replace(/^0+/, '');
  if (!digits) return '0';

  let end = digits.length;
  while (digits[end - 1] === '0') end--;
  const scale = Number(exponent) - fraction.length + (digits.length - end);
  return `${sign}${digits.slice(0, end)}e${scale}`;
}

// JSON.parse exposes the original token to its reviver, even when the parsed
// number has already rounded. Reject any value the wire format would change.
export function reviveEvidenceValue(_key: string, value: unknown, context?: { source?: string }) {
  if (_key === '_bsontype') {
    throw new EvidenceValueError('The JSON key _bsontype is reserved by the MongoDB driver. Rename the key or use Text.');
  }
  if (_key === '' && !fitsStorage(value, 64)) throw new EvidenceValueError(storageError);
  if (typeof value !== 'number') return value;
  if (!hasSafeNumbers(value)) throw new EvidenceValueError(numberError);
  const source = context?.source;
  if (!source) throw new EvidenceValueError('This runtime cannot verify JSON number precision. Choose Text or use a newer browser.');
  const serialized = String(value);
  if (source !== serialized && normalizedDecimal(source) !== normalizedDecimal(serialized)) {
    throw new EvidenceValueError(numberError);
  }
  return value;
}

// A reviver sees only the last occurrence of a key. Scan the original string
// tokens, decoding names with JSON.parse so escaped equivalents also match.
// Native JSON parsing remains responsible for syntax and number validation.
export function checkUniqueKeys(text: string) {
  const objects: Set<string>[] = [];
  for (const [token] of text.matchAll(/[{}]|"(?:[^"\\]|\\.)*"\s*:?/g)) {
    if (token === '{') objects.push(new Set());
    else if (token === '}') objects.pop();
    else if (token.endsWith(':')) {
      const keys = objects.at(-1);
      if (!keys) continue;
      const key: string = JSON.parse(token.slice(0, -1));
      if (keys.has(key)) throw new EvidenceValueError('Duplicate JSON key. Use each name only once per object.');
      keys.add(key);
    }
  }
}
