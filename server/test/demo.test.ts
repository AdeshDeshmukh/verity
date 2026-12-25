import { describe, expect, it } from 'vitest';
import { compare } from '../src/compare.js';
import { DEMO_END_DATE, demoPlan, runDemo } from '../src/demo.js';

describe('date-filter demo', () => {
  it('exposes a midnight regression even though both revisions pass four checks', () => {
    const endDate = DEMO_END_DATE;
    const plan = demoPlan(endDate);
    expect(endDate).toBe('2026-09-30');
    expect(plan.scenarios).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'S4', input: { timestamp: '2026-09-30T15:00:00Z', endDate }, expected: true }),
      expect.objectContaining({ id: 'S5', input: { timestamp: '2026-10-01T00:00:00Z', endDate }, expected: false }),
    ]));
    const result = compare(
      runDemo({ endDate, variant: 'original' }),
      runDemo({ endDate, variant: 'incomplete' }),
      plan,
    );

    expect(result.totals.original).toEqual({ passed: 4, failed: 1, incomplete: 0 });
    expect(result.totals.candidate).toEqual(result.totals.original);
    expect(result.rows.find(row => row.scenarioId === 'S4')).toMatchObject({
      original: { actual: false, failure: { kind: 'reported-symptom' } },
      candidate: { actual: true }, outcome: 'resolved',
    });
    expect(result.rows.find(row => row.scenarioId === 'S5')).toMatchObject({
      original: { actual: false }, candidate: { actual: true, failure: { kind: 'assertion' } },
      outcome: 'regression',
    });
    expect(result.verdict).toBe('regression-detected');
  });

  it('verifies the correction that excludes the next midnight', () => {
    const endDate = DEMO_END_DATE;
    const result = compare(
      runDemo({ endDate, variant: 'original' }),
      runDemo({ endDate, variant: 'correct' }),
      demoPlan(endDate),
    );
    expect(result.totals.candidate).toEqual({ passed: 5, failed: 0, incomplete: 0 });
    expect(result.target).toEqual({ scenarioId: 'S4', assessment: 'fixed' });
    expect(result.rows.find(row => row.scenarioId === 'S5')).toMatchObject({
      candidate: { actual: false }, outcome: 'preserved',
    });
    expect(result.verdict).toBe('verified');
  });

  it('recomputes the expected and actual outcomes when the end date moves', () => {
    const endDate = '2026-10-01';
    const before = runDemo({ endDate, variant: 'original' });
    const after = runDemo({ endDate, variant: 'correct' });
    const result = compare(before, after, demoPlan(endDate));

    expect(after.scenarios.find((entry) => entry.id === 'S5')?.expected).toBe(true);
    expect(before.observations.every((entry) => entry.status === 'pass')).toBe(true);
    expect(after.observations.every((entry) => entry.status === 'pass')).toBe(true);
    expect(result.verdict).toBe('original-bug-unconfirmed');
  });

  it('does not relabel a different date-boundary failure as the reported symptom', () => {
    const endDate = '2026-09-29';
    const result = compare(
      runDemo({ endDate, variant: 'original' }),
      runDemo({ endDate, variant: 'correct' }),
      demoPlan(endDate),
    );
    expect(result.rows.find((row) => row.scenarioId === 'S2')?.outcome).toBe('resolved');
    expect(result.verdict).toBe('original-bug-unconfirmed');
  });

  it.each(['2026-02-29', '2026-09-31', '2026-13-01', '2026-9-30', 'nonsense'])(
    'rejects invalid date %s',
    (endDate) => expect(() => runDemo({ endDate, variant: 'original' })).toThrow(),
  );

  it('rejects unknown variants and accepts a real leap day', () => {
    expect(() => runDemo({ endDate: '2028-02-29', variant: 'custom' })).toThrow();
    expect(runDemo({ endDate: '2028-02-29', variant: 'correct' }).observations).toHaveLength(5);
  });
});
