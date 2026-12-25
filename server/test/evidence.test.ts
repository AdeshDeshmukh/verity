import { describe, expect, it } from 'vitest';
import { comparisonPlanSchema, runEvidenceSchema, scenarioSchema } from '../src/evidence.js';
import { EvidenceValueError, reviveEvidenceValue } from '../src/evidence-value.js';

const scenario = {
  id: 'S1', label: 'Check output', testReference: 'output.test.ts',
  assertionMode: 'exact', input: { value: false }, expected: null,
};
const pass = { scenarioId: 'S1', status: 'pass', actual: null };
const run = {
  scenarios: [scenario], observations: [pass], dataset: 'sample',
  steps: ['Run check'], environment: { timezone: 'UTC' },
};

describe('evidence contracts', () => {
  it('accepts manual and exact scenarios and keeps literal JSON values intact', () => {
    const input = [null, false, 0, '0', '  ', { label: '🧪' }];
    const manual = { ...scenario, id: 'S2', assertionMode: 'manual', input };
    const plan = { scenarios: [scenario, manual], targetId: 'S1' };
    expect(comparisonPlanSchema.parse(plan)).toEqual(plan);
    expect(runEvidenceSchema.parse(run)).toEqual(run);
    expect(comparisonPlanSchema.safeParse({ ...plan, scenarios: [] }).success).toBe(false);
    expect(comparisonPlanSchema.safeParse({ ...plan, targetId: ' ' }).success).toBe(false);
  });

  it('accepts a documented failure and distinguishes unobserved results', () => {
    const failure = { kind: 'reported-symptom', detail: 'Unexpected value' };
    const failed = { ...pass, status: 'fail', actual: false, failure };
    for (const observation of [failed, ...['missing', 'blocked', 'skipped'].map(status => ({
      scenarioId: 'S1', status, note: 'No result',
    }))]) {
      const evidence = { ...run, observations: [observation] };
      expect(runEvidenceSchema.parse(evidence)).toEqual(evidence);
    }
  });

  it('rejects contradictory fields, absent output and incomplete failures', () => {
    for (const observation of [
      { scenarioId: 'S1', status: 'pass' },
      { ...pass, status: 'blocked' },
      { ...pass, status: 'fail' },
      { ...pass, status: 'fail', failure: { kind: 'setup', detail: ' ' } },
      { ...pass, verdict: 'verified' },
    ]) {
      expect(runEvidenceSchema.safeParse({ ...run, observations: [observation] }).success).toBe(false);
    }
  });

  it('requires run conditions and limits each run to 100 scenarios and observations', () => {
    for (const change of [
      { steps: [] }, { dataset: ' ' }, { environment: {} }, { environment: { ' os': 'Linux' } },
      { scenarios: Array(101).fill(scenario) }, { observations: Array(101).fill(pass) },
    ]) {
      expect(runEvidenceSchema.safeParse({ ...run, ...change }).success).toBe(false);
    }
  });

  it('rejects nested values that cannot be preserved in storage', () => {
    for (const input of [
      JSON.parse('{"__proto__":null}'), { _bsontype: 'x' }, { 'bad\0key': 1 },
      '\uD800', -0, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1,
    ]) {
      expect(scenarioSchema.safeParse({ ...scenario, input: { nested: [input] } }).success).toBe(false);
    }
  });

  it('accepts 48 nested levels and rejects the next one', () => {
    let input: unknown = null;
    for (let i = 0; i < 48; i++) input = [input];
    expect(scenarioSchema.safeParse({ ...scenario, input }).success).toBe(true);
    expect(scenarioSchema.safeParse({ ...scenario, input: [input] }).success).toBe(false);
  });
});

describe('JSON evidence decoding', () => {
  it('preserves equivalent decimal notation and quoted digits', () => {
    expect(JSON.parse('[0.10,1e-1,100e-3,"9007199254740993"]', reviveEvidenceValue))
      .toEqual([0.1, 0.1, 0.1, '9007199254740993']);
  });

  it.each(['-0', '9007199254740993', '1e309', '1e-400', '0.10000000000000001', '1.0000000000000001'])(
    'rejects unsafe or lossy numeric token %s', token => {
      expect(() => JSON.parse('{"actual":[' + token + ']}', reviveEvidenceValue)).toThrow(EvidenceValueError);
    },
  );
});
