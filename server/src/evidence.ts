import { z } from 'zod';
import { fitsStorage, hasSafeNumbers, numberError, storageError } from './evidence-value.js';

const text = z.string().trim().min(1);
const evidenceValue = z.unknown().refine((value) => fitsStorage(value), storageError)
  .pipe(z.json()).refine(hasSafeNumbers, numberError);
const environmentKey = z.string().min(1).refine((key) => key === key.trim(), 'Remove surrounding spaces from environment labels.');

export const scenarioSchema = z.strictObject({
  id: text,
  label: text,
  testReference: text,
  assertionMode: z.enum(['exact', 'manual']),
  input: evidenceValue,
  expected: evidenceValue,
});

const observationSchema = z.discriminatedUnion('status', [
  z.strictObject({ scenarioId: text, status: z.literal('pass'), actual: evidenceValue }),
  z.strictObject({
    scenarioId: text,
    status: z.literal('fail'),
    actual: evidenceValue,
    failure: z.strictObject({
      kind: z.enum(['reported-symptom', 'assertion', 'setup', 'other']),
      detail: text,
    }),
  }),
  z.strictObject({
    scenarioId: text,
    status: z.enum(['missing', 'skipped', 'blocked']),
    note: text.optional(),
  }),
]);

export const runEvidenceSchema = z.strictObject({
  scenarios: z.array(scenarioSchema).max(100),
  observations: z.array(observationSchema).max(100),
  dataset: text,
  steps: z.array(text).min(1),
  environment: z.unknown().refine((value) => fitsStorage(value), storageError)
    .pipe(z.record(environmentKey, text)).refine((fields) => Object.keys(fields).length > 0, {
      message: 'At least one environment detail is required',
    }),
});

export const comparisonPlanSchema = z.strictObject({
  scenarios: z.array(scenarioSchema).min(1),
  targetId: text,
});

export type Scenario = z.infer<typeof scenarioSchema>;
export type ComparisonPlan = z.infer<typeof comparisonPlanSchema>;
export type RunEvidence = z.infer<typeof runEvidenceSchema>;
export type Observation = z.infer<typeof observationSchema>;
