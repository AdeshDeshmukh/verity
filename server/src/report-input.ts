import { z } from 'zod';
import { ComparisonInputError } from './compare.js';
import { demoPlan } from './demo.js';
import { scenarioSchema } from './evidence.js';

const text = z.string().trim().min(1);

const manualReport = z.strictObject({
  mode: z.literal('manual'),
  project: text.max(100),
  title: text.max(160),
  issueUrl: z.url({ protocol: /^https?$/ }).optional(),
  observedProblem: text.max(8000),
  steps: z.array(text.max(2000)).min(1).max(50),
  prerequisites: z.string().trim().max(8000).default(''),
  scenarios: z.array(scenarioSchema).min(1).max(100),
  targetId: text,
});

const newReportSchema = z.discriminatedUnion('mode', [
  manualReport,
  z.strictObject({ mode: z.literal('demo'), endDate: z.iso.date() }),
]);

export function prepareReport(input: unknown) {
  const payload = newReportSchema.parse(input);
  if (payload.mode === 'demo') {
    const { endDate } = payload;
    return {
      mode: payload.mode, endDate,
      project: 'Verity synthetic demo',
      title: `Inclusive end-date filter · ${endDate} UTC`,
      observedProblem: 'Selecting an end date excludes records from later on that date.',
      steps: ['Apply the inclusive UTC end-date filter to the synthetic records.'],
      prerequisites: 'Bundled synthetic UTC records.',
      ...demoPlan(endDate),
    };
  }

  const ids = new Set(payload.scenarios.map((scenario) => scenario.id));
  if (ids.size !== payload.scenarios.length) throw new ComparisonInputError('Duplicate scenario ID.');
  if (!ids.has(payload.targetId)) throw new ComparisonInputError('Target ID must identify a required scenario.');
  return payload;
}

export type ReportInput = ReturnType<typeof prepareReport>;
