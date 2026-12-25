import { isDeepStrictEqual } from 'node:util';
import {
  comparisonPlanSchema, runEvidenceSchema,
  type ComparisonPlan, type Observation, type RunEvidence, type Scenario,
} from './evidence.js';

export type { Observation, RunEvidence } from './evidence.js';

type Outcome = 'resolved' | 'regression' | 'still-failing' | 'preserved' | 'newly-tested' | 'inconclusive';
type Assessment = 'fixed' | 'still-failing' | 'original-bug-unconfirmed' | 'inconclusive';
type Verdict = 'verified' | 'regression-detected' | 'needs-review' | 'still-failing' | 'original-bug-unconfirmed' | 'inconclusive';
type EvidenceField = 'input' | 'expected' | 'testReference' | 'assertionMode' | 'environment' | 'dataset' | 'steps';
type Warning =
  | {
    kind: 'condition-changed'; field: EvidenceField; scenarioId?: string;
    planned?: unknown; original: unknown; candidate: unknown;
  }
  | {
    kind: 'output-contradicts-status'; field: 'actual'; scenarioId: string;
    run: 'original' | 'candidate'; status: 'pass' | 'fail'; expected: unknown; actual: unknown;
  };
type Row = {
  scenarioId: string;
  label: string;
  assertionMode: Scenario['assertionMode'];
  original: Observation;
  candidate: Observation;
  outcome: Outcome;
};

export class ComparisonInputError extends Error {
  override name = 'ComparisonInputError';
}

function index<T>(entries: T[], idOf: (entry: T) => string, duplicateMessage: string) {
  const indexed = new Map<string, T>();
  for (const entry of entries) {
    const id = idOf(entry);
    if (indexed.has(id)) throw new ComparisonInputError(`${duplicateMessage}: ${id}`);
    indexed.set(id, entry);
  }
  return indexed;
}

function indexRun(run: RunEvidence) {
  const scenarios = index(run.scenarios, (scenario) => scenario.id, 'Duplicate scenario ID');
  const observations = index(run.observations, (observation) => observation.scenarioId, 'Duplicate observation');
  for (const id of observations.keys()) {
    if (!scenarios.has(id)) throw new ComparisonInputError(`Unknown scenario ID: ${id}`);
  }
  return { scenarios, observations };
}

function isSetupFailure(observation: Observation) {
  return observation.status === 'fail' && observation.failure.kind === 'setup';
}

function checkExactResult(
  scenario: Scenario, observation: Observation, run: 'original' | 'candidate',
): Warning | undefined {
  if (scenario.assertionMode !== 'exact') return;
  const { status } = observation;
  if (status !== 'pass' && status !== 'fail') return;
  if (status === 'fail' && observation.failure.kind !== 'assertion' &&
    observation.failure.kind !== 'reported-symptom') return;
  const matches = isDeepStrictEqual(scenario.expected, observation.actual);
  if (matches === (status === 'pass')) return;
  return {
    kind: 'output-contradicts-status', field: 'actual', scenarioId: scenario.id, run,
    status, expected: scenario.expected, actual: observation.actual,
  };
}

function classify(original: Observation, candidate: Observation, isTarget: boolean): Outcome {
  if (isSetupFailure(original) || isSetupFailure(candidate)) return 'inconclusive';
  if (candidate.status !== 'pass' && candidate.status !== 'fail') return 'inconclusive';
  if (original.status === 'missing') return 'newly-tested';
  if (original.status === 'pass') return candidate.status === 'pass' ? 'preserved' : 'regression';
  if (original.status !== 'fail') return 'inconclusive';
  if (candidate.status === 'fail') return 'still-failing';
  const { kind } = original.failure;
  return kind === 'reported-symptom' || (!isTarget && kind === 'assertion') ? 'resolved' : 'inconclusive';
}

function assessTarget(row: Row, comparable: boolean): Assessment {
  if (!comparable) return 'inconclusive';
  if (row.original.status === 'pass') return 'original-bug-unconfirmed';
  if (row.original.status !== 'fail') return 'inconclusive';
  if (row.original.failure.kind !== 'reported-symptom') return 'original-bug-unconfirmed';
  if (row.outcome === 'resolved') return 'fixed';
  if (row.outcome === 'still-failing') return 'still-failing';
  return 'inconclusive';
}

function countObserved(run: Observation[]) {
  const totals = { passed: 0, failed: 0, incomplete: 0 };
  for (const { status } of run) {
    if (status === 'pass') totals.passed++;
    else if (status === 'fail') totals.failed++;
    else totals.incomplete++;
  }
  return totals;
}

function getVerdict(warnings: Warning[], outcomes: Record<Outcome, number>, target: Assessment): Verdict {
  if (warnings.length > 0) return 'needs-review';
  if (outcomes.regression > 0) return 'regression-detected';
  if (outcomes['still-failing'] > 0) return 'still-failing';
  if (target === 'original-bug-unconfirmed') return target;
  if (outcomes.inconclusive > 0 || outcomes['newly-tested'] > 0 || target !== 'fixed') return 'inconclusive';
  return 'verified';
}

// Supply the plan from the saved report or bundled fixture, independently of both runs.
export function compare(original: RunEvidence, candidate: RunEvidence, plan: ComparisonPlan) {
  const { scenarios, targetId } = comparisonPlanSchema.parse(plan);
  const required = index(scenarios, (scenario) => scenario.id, 'Duplicate required scenario ID');
  const before = runEvidenceSchema.parse(original);
  const after = runEvidenceSchema.parse(candidate);
  const baseline = indexRun(before);
  const proposed = indexRun(after);
  if (!required.has(targetId)) {
    throw new ComparisonInputError(`Unknown target scenario ID: ${targetId}`);
  }
  for (const id of baseline.scenarios.keys()) {
    if (!required.has(id)) throw new ComparisonInputError(`Unknown original scenario ID: ${id}`);
  }
  for (const id of proposed.scenarios.keys()) {
    if (!required.has(id)) throw new ComparisonInputError(`Unknown candidate scenario ID: ${id}`);
  }

  const warnings: Warning[] = [];
  for (const field of ['environment', 'dataset', 'steps'] as const) {
    if (!isDeepStrictEqual(before[field], after[field])) {
      warnings.push({ kind: 'condition-changed', field, original: before[field], candidate: after[field] });
    }
  }
  const sharedConditionsMatch = warnings.length === 0;
  const rows: Row[] = [];
  const outcomes: Record<Outcome, number> = {
    resolved: 0, regression: 0, 'still-failing': 0, preserved: 0, 'newly-tested': 0, inconclusive: 0,
  };
  let assessment: Assessment = 'inconclusive';

  for (const scenarioId of [...required.keys()].sort()) {
    const scenario = required.get(scenarioId)!;
    const baselineScenario = baseline.scenarios.get(scenarioId);
    const candidateScenario = proposed.scenarios.get(scenarioId);
    const warningsBefore = warnings.length;
    for (const field of ['input', 'expected', 'testReference', 'assertionMode'] as const) {
      if ((baselineScenario && !isDeepStrictEqual(scenario[field], baselineScenario[field])) ||
        (candidateScenario && !isDeepStrictEqual(scenario[field], candidateScenario[field]))) {
        warnings.push({
          kind: 'condition-changed', field, scenarioId, planned: scenario[field],
          original: baselineScenario?.[field], candidate: candidateScenario?.[field],
        });
      }
    }
    const original: Observation = baseline.observations.get(scenarioId) ?? { scenarioId, status: 'missing' };
    const candidate: Observation = proposed.observations.get(scenarioId) ?? { scenarioId, status: 'missing' };
    if (warnings.length === warningsBefore) {
      const baselineWarning = checkExactResult(scenario, original, 'original');
      if (baselineWarning) warnings.push(baselineWarning);
      const candidateWarning = checkExactResult(scenario, candidate, 'candidate');
      if (candidateWarning) warnings.push(candidateWarning);
    }
    const comparable = sharedConditionsMatch && baselineScenario !== undefined &&
      candidateScenario !== undefined && warnings.length === warningsBefore;
    const isTarget = scenarioId === targetId;
    const outcome = comparable ? classify(original, candidate, isTarget) : 'inconclusive';
    const row = { scenarioId, label: scenario.label, assertionMode: scenario.assertionMode, original, candidate, outcome };
    rows.push(row);
    outcomes[outcome]++;
    if (isTarget) assessment = assessTarget(row, comparable);
  }

  return {
    rows,
    totals: {
      original: countObserved(rows.map((row) => row.original)),
      candidate: countObserved(rows.map((row) => row.candidate)),
      outcomes,
    },
    target: { scenarioId: targetId, assessment },
    warnings,
    verdict: getVerdict(warnings, outcomes, assessment),
  };
}

export type Comparison = ReturnType<typeof compare>;
