import { canonicalJson } from '../../server/src/canonical-json.js';
import type { Observation, Scenario } from '../../server/src/evidence.js';
import { editValue, readLines, readValue, type ValueDraft } from './form-values';
import type { Report } from './report-api';

export type FailureKind = Extract<Observation, { status: 'fail' }>['failure']['kind'];
export type Draft = {
  input: ValueDraft; expected: ValueDraft; testReference: string; status: Observation['status'];
  actual: ValueDraft; failureKind: FailureKind | ''; note: string; stale: string[];
};
export type Run = { revision: string; dataset: string; environment: string; steps: string; rows: Record<string, Draft> };

export function newObservation(status: Draft['status'], expected: ValueDraft) {
  return {
    status, actual: { text: '', format: expected.format },
    failureKind: '' as const, note: '', stale: [] as string[],
  };
}

export function newRun(report: Report): Run {
  return {
    revision: '', dataset: '', environment: '', steps: report.steps.join('\n'),
    rows: Object.fromEntries(report.scenarios.map((scenario) => {
      const expected = editValue(scenario.expected);
      return [scenario.id, {
        input: editValue(scenario.input), expected, testReference: scenario.testReference,
        ...newObservation('missing', expected),
      }];
    })),
  };
}

function sameValue(left: ValueDraft, right: ValueDraft) {
  if (left.text === right.text && left.format === right.format) return true;
  try {
    return canonicalJson(readValue(left, '')) === canonicalJson(readValue(right, ''));
  } catch {
    return false;
  }
}

export function contextChanges(before: Run, after: Run) {
  const changed: string[] = [];
  if (before.dataset.trim() !== after.dataset.trim()) changed.push('dataset');
  if (before.environment.trim() !== after.environment.trim()) changed.push('environment');
  if (readLines(before.steps).join('\n') !== readLines(after.steps).join('\n')) changed.push('steps');
  return changed;
}

export function scenarioChanges(before: Draft, after: Draft) {
  const changed: string[] = [];
  if (!sameValue(before.input, after.input)) changed.push('input');
  if (!sameValue(before.expected, after.expected)) changed.push('expected output');
  if (before.testReference.trim() !== after.testReference.trim()) changed.push('test reference');
  return changed;
}

// Edits and bulk copies take the same path. Only an explicit confirmation or
// a new observation can clear a previous change, even if the user copies again.
export function updateRun(before: Run, after: Run): Run {
  const shared = contextChanges(before, after);
  if (before.revision.trim() !== after.revision.trim()) shared.push('revision');
  const rows = { ...after.rows };
  for (const [id, row] of Object.entries(rows)) {
    const previous = before.rows[id];
    if (row.status === 'missing' || previous.status === 'missing') continue;
    const changes = [...shared, ...scenarioChanges(previous, row)];
    if (changes.length) rows[id] = { ...row, stale: [...new Set([...row.stale, ...changes])] };
  }
  return { ...after, rows };
}

export function toEvidence(run: Run, scenarios: Scenario[], side: string) {
  return {
    revision: run.revision.trim(),
    evidence: {
      dataset: run.dataset.trim(), environment: { description: run.environment.trim() },
      steps: readLines(run.steps),
      scenarios: scenarios.map((scenario) => {
        const { input, expected, testReference } = run.rows[scenario.id];
        const field = `${side} ${scenario.id}`;
        return {
          ...scenario, input: readValue(input, `${field} input`),
          expected: readValue(expected, `${field} expected output`), testReference: testReference.trim(),
        };
      }),
      observations: scenarios.map(({ id }): Observation => {
        const row = run.rows[id];
        const field = `${side} ${id} actual output`;
        if (row.status === 'pass') return { scenarioId: id, status: 'pass', actual: readValue(row.actual, field) };
        if (row.status === 'fail') {
          if (!row.failureKind) throw new Error(`Choose a failure reason for ${id}.`);
          return { scenarioId: id, status: 'fail', actual: readValue(row.actual, field), failure: { kind: row.failureKind, detail: row.note.trim() } };
        }
        return { scenarioId: id, status: row.status, note: row.note.trim() || undefined };
      }),
    },
  };
}
