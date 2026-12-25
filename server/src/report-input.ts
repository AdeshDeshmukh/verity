import { z } from 'zod';
import { ComparisonInputError, compare } from './compare.js';
import { demoPlan, runDemo } from './demo.js';
import { runEvidenceSchema, scenarioSchema } from './evidence.js';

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

const revisionRun = z.strictObject({ revision: text.max(200), evidence: runEvidenceSchema });
const candidateVariant = z.enum(['incomplete', 'correct']);
const demoPreview = z.strictObject({ endDate: z.iso.date(), candidateVariant });
const verificationInput = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('manual'), original: revisionRun, candidate: revisionRun }),
  z.strictObject({ mode: z.literal('demo'), candidateVariant }),
]);

export const parseVerification = (input: unknown) => verificationInput.parse(input);

export function prepareVerification(report: ReportInput, request: ReturnType<typeof parseVerification>) {
  if (request.mode === 'demo') {
    if (report.mode !== 'demo') {
      throw new ComparisonInputError('Computed runs require a report created from the bundled demo.');
    }
    const { endDate } = report;
    const { candidateVariant } = request;
    const original = { revision: 'demo:original', evidence: runDemo({ endDate, variant: 'original' }) };
    const candidate = {
      revision: `demo:${candidateVariant}`,
      evidence: runDemo({ endDate, variant: candidateVariant }),
    };
    return {
      source: 'computed-demo' as const, original, candidate, demo: { endDate, candidateVariant },
      comparison: compare(original.evidence, candidate.evidence, demoPlan(endDate)),
    };
  }

  const { original, candidate } = request;
  if (original.revision === candidate.revision) {
    throw new ComparisonInputError('Original and candidate revisions must differ.');
  }
  return {
    source: 'manual' as const, original, candidate,
    comparison: compare(original.evidence, candidate.evidence, {
      scenarios: report.scenarios, targetId: report.targetId,
    }),
  };
}

export type VerificationInput = ReturnType<typeof prepareVerification>;

export function prepareDemoPreview(input: unknown) {
  const { endDate, candidateVariant } = demoPreview.parse(input);
  const report = prepareReport({ mode: 'demo', endDate });
  const result = prepareVerification(report, { mode: 'demo', candidateVariant });
  return { plan: { targetId: report.targetId, scenarios: report.scenarios }, ...result };
}

export type DemoParameters = z.infer<typeof demoPreview>;
export type DemoPreview = ReturnType<typeof prepareDemoPreview>;
