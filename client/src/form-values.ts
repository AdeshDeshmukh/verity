import type { Scenario } from '../../server/src/evidence.js';
import { checkUniqueKeys, EvidenceValueError, fitsStorage, reviveEvidenceValue, storageError } from '../../server/src/evidence-value.js';

type Value = Scenario['expected'];
export type ValueDraft = { text: string; format: 'text' | 'json' };

export function editValue(value: Value): ValueDraft {
  return typeof value === 'string' && value.length > 0 && !value.includes('\r')
    ? { text: value, format: 'text' }
    : { text: JSON.stringify(value, null, 2), format: 'json' };
}

export function readValue({ text, format }: ValueDraft, field: string): Value {
  try {
    if (format === 'json') checkUniqueKeys(text);
    const value = format === 'text' ? text : JSON.parse(text, reviveEvidenceValue);
    if (!fitsStorage(value)) throw new EvidenceValueError(storageError);
    return value;
  } catch (error) {
    if (error instanceof EvidenceValueError) throw new Error(`${field} — ${error.message}`, { cause: error });
    throw new Error(`${field} needs valid JSON. Choose Text for literal values.`, { cause: error });
  }
}

export const readLines = (text: string) => text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
