import { describe, expect, it } from 'vitest';
import { compare as compareEvidence, type RunEvidence, type Observation } from '../src/compare.js';

const target = 'S4';
function planFixture() {
  return {
    targetId: target,
    scenarios: [true, true, true, true, false].map((expected, i) => ({
      id: 'S' + (i + 1), label: 'Record ' + (i + 1), testReference: 'record-filter',
      assertionMode: 'exact' as const, input: { index: i }, expected,
    })),
  };
}

function run(failingId?: 'S4' | 'S5'): RunEvidence {
  const { scenarios } = planFixture();
  return {
    scenarios,
    observations: scenarios.map(({ id, expected }): Observation => {
      if (id !== failingId) return { scenarioId: id, status: 'pass', actual: expected };
      return {
        scenarioId: id, status: 'fail', actual: !expected,
        failure: {
          kind: id === target ? 'reported-symptom' : 'assertion',
          detail: id === target ? 'Missing record' : 'Unexpected record',
        },
      };
    }),
    dataset: 'records', steps: ['Filter records'], environment: { timezone: 'UTC', runtime: 'test' },
  };
}

const original = () => run('S4');
const correct = () => run();
const incomplete = () => run('S5');

function compare(original: RunEvidence, candidate: RunEvidence, targetId: string) {
  return compareEvidence(original, candidate, { ...planFixture(), targetId });
}

function replaceObservation(run: RunEvidence, observation: Observation): RunEvidence {
  return {
    ...run,
    observations: run.observations.map((entry) =>
      entry.scenarioId === observation.scenarioId ? observation : entry,
    ),
  };
}

describe('compare evidence across revisions', () => {
  it('rejects dropped JSON fields and ambiguous environment labels before comparing', () => {
    const candidate = correct();
    candidate.scenarios[0].input = JSON.parse('{"__proto__":false}');
    expect(() => compare(original(), candidate, target)).toThrow();
    const ambiguous = correct();
    ambiguous.environment = { ' timezone': 'IST', timezone: 'UTC', runtime: ambiguous.environment.runtime };
    expect(() => compare(original(), ambiguous, target)).toThrow();
  });

  it('keeps the S5 regression visible when a changed S2 expectation takes priority', () => {
    const candidate = incomplete();
    candidate.scenarios[1].expected = null;
    const result = compare(original(), candidate, target);
    expect(result.verdict).toBe('needs-review');
    expect(result.rows.find((row) => row.scenarioId === 'S2')?.outcome).toBe('inconclusive');
    expect(result.rows.find((row) => row.scenarioId === 'S5')?.outcome).toBe('regression');
    expect(result.totals.outcomes.regression).toBe(1);
  });

  it.each([Infinity, -Infinity, -0, 2 ** 53, -(2 ** 53)])('rejects unsafe nested evidence numbers like %s', (value) => {
    const candidate = replaceObservation(correct(), {
      scenarioId: 'S5', status: 'pass', actual: { results: [value] },
    });
    expect(() => compare(original(), candidate, target)).toThrow(/actual/);
  });

  it('keeps a required scenario inconclusive when both runs omit it', () => {
    function omitS5(run: RunEvidence): RunEvidence {
      return {
        ...run,
        scenarios: run.scenarios.filter(({ id }) => id !== 'S5'),
        observations: run.observations.filter(({ scenarioId }) => scenarioId !== 'S5'),
      };
    }
    const result = compare(omitS5(original()), omitS5(incomplete()), target);
    expect(result.verdict).toBe('inconclusive');
    expect(result.rows.find(({ scenarioId }) => scenarioId === 'S5')).toMatchObject({
      outcome: 'inconclusive',
      original: { status: 'missing' },
      candidate: { status: 'missing' },
    });
  });

  it('withholds verification when a passing exact result contradicts its expected output', () => {
    const candidate = replaceObservation(correct(), { scenarioId: 'S5', status: 'pass', actual: true });
    const result = compare(original(), candidate, target);
    expect(result.verdict).toBe('needs-review');
    expect(result.rows.find(({ scenarioId }) => scenarioId === 'S5')?.outcome).toBe('inconclusive');
    expect(result.warnings).toContainEqual(expect.objectContaining({
      kind: 'output-contradicts-status', scenarioId: 'S5', run: 'candidate', expected: false, actual: true,
    }));
  });

  it('checks a reported assertion failure against the original exact expectation', () => {
    const baseline = replaceObservation(original(), {
      scenarioId: 'S4', status: 'fail', actual: true,
      failure: { kind: 'reported-symptom', detail: 'Target assertion failed.' },
    });
    const result = compare(baseline, correct(), target);
    expect(result.verdict).toBe('needs-review');
    expect(result.warnings).toContainEqual(expect.objectContaining({
      kind: 'output-contradicts-status', scenarioId: 'S4', run: 'original', status: 'fail',
    }));
  });

  it('allows contributor judgments for a scenario defined as manual', () => {
    const baseline = original();
    const candidate = correct();
    const plan = planFixture();
    const manual = { ...plan.scenarios[4], assertionMode: 'manual' } as const;
    baseline.scenarios[4] = manual;
    candidate.scenarios[4] = manual;
    const result = compareEvidence(
      baseline,
      replaceObservation(candidate, { scenarioId: 'S5', status: 'pass', actual: 'Excluded after a log review.' }),
      { ...plan, scenarios: [...plan.scenarios.slice(0, 4), manual] },
    );
    expect(result.verdict).toBe('verified');
    expect(result.rows.find(({ scenarioId }) => scenarioId === 'S5')?.assertionMode).toBe('manual');
  });

  it('flags both runs changing an exact rule to manual against the report plan', () => {
    const baseline = original();
    const candidate = correct();
    baseline.scenarios[4].assertionMode = 'manual';
    candidate.scenarios[4].assertionMode = 'manual';
    const result = compare(baseline, candidate, target);
    expect(result.verdict).toBe('needs-review');
    expect(result.warnings).toContainEqual(expect.objectContaining({
      field: 'assertionMode', scenarioId: 'S5', planned: 'exact', original: 'manual', candidate: 'manual',
    }));
  });

  it('catches a regression in a different scenario despite unchanged 4/5 totals', () => {
    const result = compare(original(), incomplete(), target);
    expect(result.totals.original).toEqual({ passed: 4, failed: 1, incomplete: 0 });
    expect(result.totals.candidate).toEqual({ passed: 4, failed: 1, incomplete: 0 });
    expect(result.totals.outcomes).toMatchObject({ resolved: 1, regression: 1, preserved: 3 });
    expect(result.rows.find((row) => row.scenarioId === 'S5')?.outcome).toBe('regression');
    expect(result.target).toEqual({ scenarioId: target, assessment: 'fixed' });
    expect(result.verdict).toBe('regression-detected');
  });

  it('verifies the correct fix and preserves the other four scenarios', () => {
    const result = compare(original(), correct(), target);
    expect(result.totals.candidate).toEqual({ passed: 5, failed: 0, incomplete: 0 });
    expect(result.totals.outcomes).toMatchObject({ resolved: 1, regression: 0, preserved: 4 });
    expect(result.verdict).toBe('verified');
  });

  it('matches stable IDs regardless of scenario and observation ordering', () => {
    function reverse(run: RunEvidence): RunEvidence {
      return { ...run, scenarios: [...run.scenarios].reverse(), observations: [...run.observations].reverse() };
    }
    expect(compare(reverse(original()), reverse(incomplete()), target))
      .toEqual(compare(original(), incomplete(), target));
  });

  it('treats equivalent JSON with different object key order as comparable', () => {
    const baseline = original();
    const candidate = correct();
    baseline.scenarios[3].input = { range: ['a', 'b'], inclusive: true };
    candidate.scenarios[3].input = { inclusive: true, range: ['a', 'b'] };
    const plan = { targetId: target, scenarios: structuredClone(baseline.scenarios) };
    expect(compareEvidence(baseline, candidate, plan).verdict).toBe('verified');
  });

  it.each(['input', 'expected', 'testReference'] as const)('flags a changed %s on just that scenario', (field) => {
    const candidate = incomplete();
    candidate.scenarios[3][field] = 'changed';
    const result = compare(original(), candidate, target);
    expect(result.warnings).toContainEqual(expect.objectContaining({ field, scenarioId: target, candidate: 'changed' }));
    expect(result.rows.find((row) => row.scenarioId === target)?.outcome).toBe('inconclusive');
    expect(result.totals.outcomes).toMatchObject({ resolved: 0, regression: 1 });
    expect(result.verdict).toBe('needs-review');
  });

  it.each([
    { field: 'environment', change: { environment: { timezone: 'Europe/Berlin' } } },
    { field: 'dataset', change: { dataset: 'replacement' } },
    { field: 'steps', change: { steps: ['different reproduction steps'] } },
  ])('withholds the verdict when $field changes', ({ field, change }) => {
    const result = compare(original(), { ...incomplete(), ...change }, target);
    expect(result.warnings).toContainEqual(expect.objectContaining({ field }));
    expect(result.totals.outcomes).toMatchObject({ resolved: 0, regression: 0, inconclusive: 5 });
    expect(result.verdict).toBe('needs-review');
  });

  it('cannot confirm a reported bug when the target passed in both runs', () => {
    const result = compare(correct(), correct(), target);
    expect(result.target.assessment).toBe('original-bug-unconfirmed');
    expect(result.verdict).toBe('original-bug-unconfirmed');
  });

  it.each(['setup', 'assertion'] as const)('requires a matching symptom when the original failure is %s', (kind) => {
    const baseline = replaceObservation(original(), {
      scenarioId: target, status: 'fail', actual: null, failure: { kind, detail: 'A different failure.' },
    });
    const result = compare(baseline, correct(), target);
    expect(result.target.assessment).toBe('original-bug-unconfirmed');
    expect(result.verdict).toBe('original-bug-unconfirmed');
    expect(result.totals.outcomes.resolved).toBe(0);
  });

  it('keeps a repeated target failure unresolved', () => {
    const result = compare(original(), original(), target);
    expect(result.totals.outcomes['still-failing']).toBe(1);
    expect(result.target.assessment).toBe('still-failing');
    expect(result.verdict).toBe('still-failing');
  });

  it('marks a candidate setup failure inconclusive instead of calling it a regression', () => {
    const candidate = replaceObservation(correct(), {
      scenarioId: 'S5', status: 'fail', actual: null,
      failure: { kind: 'setup', detail: 'Database unavailable before the assertion.' },
    });
    const result = compare(original(), candidate, target);
    expect(result.rows.find((row) => row.scenarioId === 'S5')?.outcome).toBe('inconclusive');
    expect(result.totals.outcomes.regression).toBe(0);
    expect(result.verdict).toBe('inconclusive');
  });

  it.each(['missing', 'skipped', 'blocked'] as const)('keeps a %s candidate result incomplete', (status) => {
    const candidate = replaceObservation(correct(), { scenarioId: 'S2', status });
    const result = compare(original(), candidate, target);
    expect(result.totals.candidate.incomplete).toBe(1);
    expect(result.verdict).toBe('inconclusive');
  });

  it('classifies a newly tested scenario and withholds verification', () => {
    const baseline = original();
    baseline.observations = baseline.observations.filter((row) => row.scenarioId !== 'S2');
    const result = compare(baseline, correct(), target);
    expect(result.rows.find((row) => row.scenarioId === 'S2')?.outcome).toBe('newly-tested');
    expect(result.verdict).toBe('inconclusive');
  });

  it('keeps a scenario with no candidate definition incomplete', () => {
    const candidate = correct();
    candidate.scenarios = candidate.scenarios.filter((row) => row.id !== 'S2');
    candidate.observations = candidate.observations.filter((row) => row.scenarioId !== 'S2');
    const result = compare(original(), candidate, target);
    expect(result.totals.original.passed).toBe(4);
    expect(result.totals.candidate.incomplete).toBe(1);
    expect(result.verdict).toBe('inconclusive');
  });

  it('uses the plan target and derives totals for a single nonnumeric ID', () => {
    const scenario = { ...planFixture().scenarios[0], id: 'search' };
    const single = (observation: Observation): RunEvidence => ({
      ...run(), scenarios: [scenario], observations: [{ ...observation, scenarioId: scenario.id }],
    });
    const result = compareEvidence(single(original().observations[3]), single(correct().observations[3]),
      { scenarios: [scenario], targetId: scenario.id });
    expect(result.verdict).toBe('verified');
    expect(result.totals.original).toEqual({ passed: 0, failed: 1, incomplete: 0 });
    expect(result.totals.candidate).toEqual({ passed: 1, failed: 0, incomplete: 0 });
    expect(result.target).toEqual({ scenarioId: 'search', assessment: 'fixed' });
  });

  it('rejects duplicate definitions and duplicate observations', () => {
    const run = original();
    expect(() => compare({ ...run, scenarios: [...run.scenarios, run.scenarios[0]] }, correct(), target))
      .toThrow(/Duplicate scenario ID/);
    expect(() => compare(run, { ...run, observations: [...run.observations, run.observations[0]] }, target))
      .toThrow(/Duplicate observation/);
  });

  it('rejects unknown observations, candidate-only definitions and unknown targets', () => {
    const run = original();
    expect(() => compare({
      ...run, observations: [...run.observations, { scenarioId: 'X', status: 'missing' }],
    }, correct(), target)).toThrow(/Unknown scenario ID/);
    expect(() => compare(run, {
      ...run, scenarios: [...run.scenarios, { ...run.scenarios[0], id: 'X' }],
    }, target)).toThrow(/Unknown candidate scenario ID/);
    expect(() => compare(run, correct(), 'X')).toThrow(/Unknown target scenario ID/);
  });

  it('rejects a passing observation without actual output and an empty failure explanation', () => {
    const candidate = correct();
    const malformed = structuredClone(candidate);
    Reflect.deleteProperty(malformed.observations[0], 'actual');
    expect(() => compare(original(), malformed, target)).toThrow(/actual/);

    const baseline = replaceObservation(original(), {
      scenarioId: target, status: 'fail', actual: false,
      failure: { kind: 'reported-symptom', detail: '   ' },
    });
    expect(() => compare(baseline, candidate, target)).toThrow(/detail/);
  });
});
