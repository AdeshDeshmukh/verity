import type { Comparison } from './compare.js';
import type { Observation, Scenario } from './evidence.js';
import type { VerificationInput } from './report-input.js';

type Row = Comparison['rows'][number];

export const verdictLabels: Record<Comparison['verdict'], string> = {
  verified: 'Verified for recorded scenarios',
  'regression-detected': 'Regression detected',
  'needs-review': 'Needs review',
  'still-failing': 'Still failing',
  'original-bug-unconfirmed': 'Original bug unconfirmed',
  inconclusive: 'Inconclusive',
};
export const outcomeLabels: Record<Row['outcome'], string> = {
  resolved: 'Resolved', regression: 'Regression', 'still-failing': 'Still failing',
  preserved: 'Preserved', 'newly-tested': 'Newly tested', inconclusive: 'Inconclusive',
};
const order: Record<Row['outcome'], number> = {
  regression: 0, 'still-failing': 1, inconclusive: 2, 'newly-tested': 3, resolved: 4, preserved: 5,
};
export const statusLabels: Record<Observation['status'], string> = {
  pass: 'Pass', fail: 'Fail', missing: 'Missing', skipped: 'Skipped', blocked: 'Blocked',
};
export const fieldLabels: Record<Comparison['warnings'][number]['field'], string> = {
  actual: 'actual output', assertionMode: 'assertion', dataset: 'dataset', environment: 'environment',
  expected: 'expected output', input: 'input', steps: 'steps', testReference: 'test reference',
};

export function displayValue(value: unknown) {
  return value === undefined ? 'Not recorded' : JSON.stringify(value);
}

export function sourceLabel(result: VerificationInput) {
  return result.source === 'manual'
    ? 'Manual evidence · contributor-reported'
    : `Computed demo · synthetic data · ${result.demo.endDate} UTC`;
}

// Match each run independently. A planned value is never evidence that a run recorded it.
export function reviewRows({ comparison, original, candidate }: VerificationInput, scenarios: Scenario[]) {
  const targetId = comparison.target.scenarioId;
  const rows = [...comparison.rows].sort((left, right) =>
    Number(right.scenarioId === targetId) - Number(left.scenarioId === targetId) ||
    order[left.outcome] - order[right.outcome],
  );
  const baseline = new Map(original.evidence.scenarios.map((scenario) => [scenario.id, scenario]));
  const proposed = new Map(candidate.evidence.scenarios.map((scenario) => [scenario.id, scenario]));
  const planned = new Map(scenarios.map((scenario) => [scenario.id, scenario]));
  return rows.map((row) => ({
    row, planned: planned.get(row.scenarioId),
    baseline: baseline.get(row.scenarioId), proposed: proposed.get(row.scenarioId),
  }));
}

// Compare recorded steps to the recipe separately from the run-to-run verdict.
export function recipeAdvisory(result: VerificationInput, steps: string[]) {
  if (result.source !== 'manual') return;
  const differs = (actual: string[]) =>
    actual.length !== steps.length || actual.some((step, i) => step !== steps[i]);
  const before = differs(result.original.evidence.steps);
  const after = differs(result.candidate.evidence.steps);
  if (!before && !after) return;
  const side = before && after ? 'Both runs use' : before ? 'The original uses' : 'The candidate uses';
  return side + ' different steps from the saved recipe. Check that the intended bug was reproduced.';
}
