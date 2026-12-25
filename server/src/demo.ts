import { z } from 'zod';
import type { ComparisonPlan, Observation, RunEvidence } from './evidence.js';

const endDateSchema = z.iso.date();
export const demoInputSchema = z.strictObject({
  endDate: endDateSchema,
  variant: z.enum(['original', 'incomplete', 'correct']),
});
export type DemoInput = z.infer<typeof demoInputSchema>;

export const DEMO_END_DATE = '2026-09-30';
export const DEMO_TARGET_ID = 'S4';

const records = [
  { id: 'S1', label: 'Sep 28 at noon', timestamp: '2026-09-28T12:00:00Z' },
  { id: 'S2', label: 'Sep 29 at noon', timestamp: '2026-09-29T12:00:00Z' },
  { id: 'S3', label: 'Sep 30 at midnight', timestamp: '2026-09-30T00:00:00Z' },
  { id: DEMO_TARGET_ID, label: 'Sep 30 at 15:00', timestamp: '2026-09-30T15:00:00Z' },
  { id: 'S5', label: 'Oct 1 at midnight', timestamp: '2026-10-01T00:00:00Z' },
];

export function demoPlan(endDate: string) {
  const date = endDateSchema.parse(endDate);
  return {
    targetId: DEMO_TARGET_ID,
    scenarios: records.map(({ id, label, timestamp }) => ({
      id, label, testReference: 'inclusive-utc-end-date', assertionMode: 'exact',
      input: { timestamp, endDate: date },
      // The expectation follows the calendar requirement independently of the cutoff.
      expected: timestamp.slice(0, 10) <= date,
    })),
  } satisfies ComparisonPlan;
}

export function runDemo(input: unknown): RunEvidence {
  const { endDate, variant } = demoInputSchema.parse(input);
  const startOfDay = Date.parse(`${endDate}T00:00:00Z`);
  const startOfNextDay = startOfDay + 86_400_000;
  const includes = {
    original: (timestamp: number) => timestamp <= startOfDay,
    incomplete: (timestamp: number) => timestamp <= startOfNextDay,
    correct: (timestamp: number) => timestamp < startOfNextDay,
  }[variant];

  const { scenarios } = demoPlan(endDate);
  const observations = scenarios.map(({ id, input, expected }): Observation => {
    const actual = includes(Date.parse(input.timestamp));
    if (actual === expected) return { scenarioId: id, status: 'pass', actual };
    return {
      scenarioId: id, status: 'fail', actual,
      failure: {
        kind: id === DEMO_TARGET_ID && expected && !actual ? 'reported-symptom' : 'assertion',
        detail: expected ? 'A record on or before the end date was excluded.' : 'A record after the end date was included.',
      },
    };
  });
  return {
    scenarios, observations,
    dataset: 'synthetic-date-boundaries-v1',
    environment: { timezone: 'UTC', runtime: 'Verity bundled date filters' },
    steps: ['Apply the inclusive UTC end-date filter to the synthetic records.'],
  };
}
