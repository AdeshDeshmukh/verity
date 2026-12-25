import { describe, expect, it } from 'vitest';
import { readValue } from './form-values';

describe('evidence number precision', () => {
  it('accepts equivalent decimal and exponent forms without changing text', () => {
    const text = '[0, 0.00, 42, 0.1, 1.50, -1.25, -125e-2, 1E+2, 1.0e-7, 9007199254740991, "1e-400"]';
    expect(readValue({ format: 'json', text }, 'output')).toEqual(
      [0, 0, 42, 0.1, 1.5, -1.25, -1.25, 100, 1e-7, Number.MAX_SAFE_INTEGER, '1e-400'],
    );
    expect(readValue({ format: 'text', text: '0.10000000000000001' }, 'output')).toBe('0.10000000000000001');
  });

  it.each(['1e-400', '-0.0e3', '1.0000000000000001', '0.10000000000000001'])(
    'rejects nested %s before the value is serialized', (token) => {
      const text = `{"items":[{"value":${token}}]}`;
      expect(() => readValue({ format: 'json', text }, 'S1 input')).toThrow(/S1 input/);
    },
  );
});

it('identifies the input with a reserved BSON key and allows plain text', () => {
  const text = '{"items":[{"_bsontype":"sample"}]}';
  expect(() => readValue({ format: 'json', text }, 'S4 actual')).toThrow(/S4 actual.*_bsontype/);
  expect(readValue({ format: 'text', text }, 'S4 actual')).toBe(text);
});

it('keeps storage-incompatible JSON out of the submitted draft', () => {
  for (const text of ['{"a\\u0000b":2}', '{"__proto__":1}', '"\\ud800"', '['.repeat(70) + '0' + ']'.repeat(70)]) {
    expect(() => readValue({ text, format: 'json' }, 'S2 input')).toThrow(/S2 input/);
  }
});

it('rejects ambiguous JSON keys per object while preserving literal text and independent keys', () => {
  const text = String.raw`{"nested":[{"actual":false,"\u0061ctual":true}]}`;
  expect(() => readValue({ format: 'json', text }, 'Candidate S1')).toThrow(/Candidate S1.*Duplicate JSON key/);
  expect(readValue({ format: 'text', text }, 'S1')).toBe(text);
  const value = [{ actual: '": } {' }, { actual: { actual: 0 } }];
  expect(readValue({ format: 'json', text: JSON.stringify(value) }, 'S1')).toEqual(value);
});
