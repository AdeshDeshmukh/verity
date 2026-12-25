import { useId, useState, type FormEvent } from 'react';
import type { Observation, Scenario } from '../../server/src/evidence.js';
import {
  contextChanges, newObservation, newRun, scenarioChanges, toEvidence, updateRun,
  type Draft, type FailureKind, type Run,
} from './run-draft';
import { ValueField } from './ValueField';
import { createVerification, type ManualVerificationInput, type Report } from './report-api';
import { SaveConfirmation, SaveError } from './SaveError';
import { useManualSave } from './useSave';

const states: Record<Observation['status'], string> = {
  missing: 'Not recorded', pass: 'Pass', fail: 'Fail', skipped: 'Skipped', blocked: 'Blocked',
};
const reasons: Record<FailureKind, string> = {
  'reported-symptom': 'Reproduced the reported symptom',
  assertion: 'Assertion failed',
  setup: 'Setup failed',
  other: 'Other failure',
};

function RunEditor({ name, run, scenarios, onChange }: {
  name: string; run: Run; scenarios: Scenario[]; onChange(run: Run): void;
}) {
  const editorId = useId();
  function changeRow(id: string, fields: Partial<Draft>) {
    onChange({ ...run, rows: { ...run.rows, [id]: { ...run.rows[id], ...fields } } });
  }
  return (
    <fieldset className="run-editor">
      <legend>{name}</legend>
      <label>Revision<input required maxLength={200} value={run.revision} onChange={(e) => onChange({ ...run, revision: e.target.value })} /></label>
      <label>Dataset<input required value={run.dataset} onChange={(e) => onChange({ ...run, dataset: e.target.value })} /></label>
      <label>Environment<input required placeholder="OS, runtime, timezone" value={run.environment} onChange={(e) => onChange({ ...run, environment: e.target.value })} /></label>
      <label>Steps used<textarea required rows={2} value={run.steps} onChange={(e) => onChange({ ...run, steps: e.target.value })} /></label>
      {scenarios.map(({ id, label }) => {
        const row = run.rows[id];
        const statusId = `${editorId}-${id}-status`;
        const failureId = `${editorId}-${id}-failure`;
        return (
          <fieldset key={id} className="scenario-form">
            <legend>{id} · {label}</legend>
            <div className="field-control">
              <label htmlFor={statusId}>Status</label>
              <select id={statusId} value={row.status}
                onChange={(e) => changeRow(id, newObservation(e.target.value as Draft['status'], row.expected))}>
                {Object.entries(states).map(([value, caption]) => <option key={value} value={value}>{caption}</option>)}
              </select>
            </div>
            {(row.status === 'pass' || row.status === 'fail') &&
              <ValueField label="Actual output" value={row.actual} onChange={(actual) => changeRow(id, { actual })} />}
            {row.status === 'fail' && <>
              <div className="field-control">
                <label htmlFor={failureId}>Failure reason</label>
                <select id={failureId} required value={row.failureKind} onChange={(e) => changeRow(id, { failureKind: e.target.value as Draft['failureKind'] })}>
                  <option value="">Choose a reason</option>
                  {Object.entries(reasons).map(([value, caption]) => <option key={value} value={value}>{caption}</option>)}
                </select>
              </div>
              <label>Failure detail<textarea required rows={2} value={row.note} onChange={(e) => changeRow(id, { note: e.target.value })} /></label>
            </>}
            {(row.status === 'skipped' || row.status === 'blocked') &&
              <label>Note (optional)<input value={row.note} onChange={(e) => changeRow(id, { note: e.target.value })} /></label>}
            <details onInvalid={(event) => { event.currentTarget.open = true; }}>
              <summary>Test conditions</summary>
              <label>Test reference<input required value={row.testReference} onChange={(e) => changeRow(id, { testReference: e.target.value })} /></label>
              <ValueField label="Input" value={row.input} onChange={(input) => changeRow(id, { input })} />
              <ValueField label="Expected output" value={row.expected} onChange={(expected) => changeRow(id, { expected })} />
            </details>
            {row.stale.length > 0 && <div className="callout" role="status">
              Changed {row.stale.join(', ')}. Check this result again or choose “Not recorded” to clear it.
              <button type="button" onClick={() => changeRow(id, { stale: [] })}>Confirm result for {id}</button>
            </div>}
          </fieldset>
        );
      })}
    </fieldset>
  );
}

export function RunForm({ report, onEdit, onSaved }: { report: Report; onEdit(): void; onSaved(id: string): void }) {
  const [original, setOriginal] = useState(() => newRun(report));
  const [candidate, setCandidate] = useState(() => newRun(report));
  const { saving, confirmation, error, save, keyFor } = useManualSave('verifications', onSaved);

  function copyConditions() {
    setCandidate((run) => updateRun(run, {
      ...run, dataset: original.dataset, environment: original.environment, steps: original.steps,
      rows: Object.fromEntries(report.scenarios.map(({ id }) => {
        const { input, expected, testReference } = original.rows[id];
        return [id, { ...run.rows[id], input, expected, testReference }];
      })),
    }));
  }

  const changedConditions = [
    ...contextChanges(original, candidate),
    ...report.scenarios.filter(({ id }) => scenarioChanges(original.rows[id], candidate.rows[id]).length).map(({ id }) => id),
  ];
  const needsConfirmation = [original, candidate].some((run) => Object.values(run.rows).some((row) => row.stale.length));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (needsConfirmation) return;
    await save(async (signal) => {
      const body: ManualVerificationInput = {
        mode: 'manual', original: toEvidence(original, report.scenarios, 'Original'),
        candidate: toEvidence(candidate, report.scenarios, 'Candidate'),
      };
      const { verification } = await createVerification(report.id, body, signal, keyFor(body));
      return { id: verification.id };
    });
  }

  return (
    <section className="panel">
      <h2>Record verification</h2>
      <p className="muted">Target scenario {report.targetId}. Enter only the outcomes you observed.</p>
      <form onChange={onEdit} onSubmit={(event) => { void submit(event); }}>
        <fieldset disabled={saving || !!confirmation} className="form-fields" aria-label="Verification evidence">
          <button className="secondary" type="button" onClick={copyConditions}>Copy original conditions to candidate</button>
          {changedConditions.length > 0 && <p className="callout">Different entries in {changedConditions.join(', ')}. Review before saving.</p>}
          <div className="run-grid">
            <RunEditor name="Original evidence" run={original} scenarios={report.scenarios}
              onChange={(next) => setOriginal(updateRun(original, next))} />
            <RunEditor name="Candidate evidence" run={candidate} scenarios={report.scenarios}
              onChange={(next) => setCandidate(updateRun(candidate, next))} />
          </div>
          <SaveError error={error} reportId={report.id} />
          {needsConfirmation && <p className="muted">Review the marked results before saving.</p>}
          <button type="submit" disabled={needsConfirmation}>{saving ? 'Saving…' : 'Save verification'}</button>
        </fieldset>
      </form>
      <SaveConfirmation receipt={confirmation} />
    </section>
  );
}
