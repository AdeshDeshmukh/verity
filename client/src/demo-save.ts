import { canonicalJson } from '../../server/src/canonical-json.js';
import type { DemoParameters, DemoPreview } from '../../server/src/report-input.js';
import { createReport, createVerification, UnknownSaveError } from './report-api';

// This cache is only an optimization. MongoDB resolves pending operations
// by their validated inputs after a reload or in a different browser.
const keys = new Map<string, string>();
function operationKey(slot: string) {
  const existing = keys.get(slot);
  if (existing) return existing;
  const key = crypto.randomUUID();
  keys.set(slot, key);
  return key;
}

export async function saveDemoReport(endDate: string, signal: AbortSignal) {
  const key = operationKey(`verity:demo:report:${endDate}`);
  const { report } = await createReport({ mode: 'demo', endDate }, signal, key);
  if (report.mode !== 'demo' || report.endDate !== endDate) throw new UnknownSaveError();
  return report.id;
}

export async function saveDemoSnapshot(reportId: string, selection: DemoParameters, preview: DemoPreview, signal: AbortSignal) {
  const { endDate, candidateVariant } = selection;
  const slot = `verity:demo:verification:${reportId}:${candidateVariant}`;
  const key = operationKey(slot);
  const { verification } = await createVerification(
    reportId, { mode: 'demo', candidateVariant }, signal, key,
  );
  const { reportSnapshot, original, candidate, comparison } = verification;
  const plan = { targetId: reportSnapshot?.targetId, scenarios: reportSnapshot?.scenarios };
  if (verification.source !== 'computed-demo' || verification.reportId !== reportId ||
      verification.demo?.endDate !== endDate || verification.demo.candidateVariant !== candidateVariant ||
      reportSnapshot?.id !== reportId || canonicalJson(plan) !== canonicalJson(preview.plan) ||
      canonicalJson(original) !== canonicalJson(preview.original) || canonicalJson(candidate) !== canonicalJson(preview.candidate) ||
      canonicalJson(comparison) !== canonicalJson(preview.comparison)) {
    throw new UnknownSaveError();
  }
  return {
    id: verification.id,
    releaseKey() {
      if (keys.get(slot) === key) keys.delete(slot);
    },
  };
}
