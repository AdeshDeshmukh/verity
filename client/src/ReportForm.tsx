import { useId, useRef, useState, type FormEvent } from 'react';
import { createReport, type ManualReportInput } from './report-api';
import { SaveConfirmation, SaveError } from './SaveError';
import { useManualSave } from './useSave';
import { readLines, readValue, type ValueDraft } from './form-values';
import { ValueField } from './ValueField';

type ScenarioDraft = {
  id: string; label: string; input: ValueDraft; expected: ValueDraft; assertionMode: 'exact' | 'manual';
};

function emptyScenario(id: string): ScenarioDraft {
  return {
    id, label: '', assertionMode: 'exact',
    input: { text: '', format: 'text' }, expected: { text: '', format: 'json' },
  };
}

export function ReportForm({ onEdit, onCreated }: { onEdit(): void; onCreated(id: string): void }) {
  const formId = useId();
  const nextId = useRef(2);
  const [scenarios, setScenarios] = useState([emptyScenario('S1')]);
  const [targetId, setTargetId] = useState('S1');
  const { saving, confirmation, error, save, keyFor } = useManualSave('reports', onCreated);

  function update(id: string, fields: Partial<ScenarioDraft>) {
    setScenarios((rows) => rows.map((row) => row.id === id ? { ...row, ...fields } : row));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? '').trim();
    await save(async (signal) => {
      const body: ManualReportInput = {
        mode: 'manual', project: value('project'), title: value('title'),
        issueUrl: value('issueUrl') || undefined, observedProblem: value('problem'),
        steps: readLines(value('steps')), prerequisites: value('prerequisites'), targetId,
        scenarios: scenarios.map(({ id, label, input, expected, assertionMode }) => ({
          id, label: label.trim(), input: readValue(input, `${id} input`), expected: readValue(expected, `${id} expected output`),
          assertionMode, testReference: id,
        })),
      };
      const { report } = await createReport(body, signal, keyFor(body));
      return { id: report.id };
    });
  }

  return (
    <section className="panel">
      <h1>New report</h1>
      <form onChange={onEdit} onSubmit={(event) => { void submit(event); }}>
        <fieldset disabled={saving || !!confirmation} className="form-fields">
          <div className="field-grid">
            <label>Project<input name="project" required maxLength={100} /></label>
            <label>Report title<input name="title" required maxLength={160} /></label>
          </div>
          <label>Issue URL (optional)<input name="issueUrl" type="url" /></label>
          <label>Observed problem<textarea name="problem" required rows={2} maxLength={8000} /></label>
          <label>Reproduction steps (one per line)<textarea name="steps" required rows={3} /></label>
          <label>Prerequisites (optional)<textarea name="prerequisites" rows={2} maxLength={8000} /></label>
          <h2>Required scenarios</h2>
          <p className="muted">Text keeps literal characters. JSON accepts values like true, null and arrays. Exact checks compare both type and value.</p>
          {scenarios.map((scenario) => (
            <fieldset key={scenario.id} className="scenario-form">
              <legend>{scenario.id}</legend>
              <label>Scenario name<input required value={scenario.label} onChange={(e) => update(scenario.id, { label: e.target.value })} /></label>
              <div className="field-grid">
                <ValueField label="Input" value={scenario.input} onChange={(input) => update(scenario.id, { input })} />
                <ValueField label="Expected output" value={scenario.expected} onChange={(expected) => update(scenario.id, { expected })} />
              </div>
              <div className="field-control">
                <label htmlFor={`${formId}-${scenario.id}-assertion`}>Assertion</label>
                <select id={`${formId}-${scenario.id}-assertion`} value={scenario.assertionMode} onChange={(e) =>
                  update(scenario.id, { assertionMode: e.target.value === 'manual' ? 'manual' : 'exact' })}>
                  <option value="exact">Exact value</option>
                  <option value="manual">Contributor judgment</option>
                </select>
              </div>
              {scenarios.length > 1 && <button className="secondary" type="button" onClick={() => {
                onEdit();
                const remaining = scenarios.filter((row) => row.id !== scenario.id);
                setScenarios(remaining);
                if (targetId === scenario.id) setTargetId(remaining[0].id);
              }}>Remove {scenario.id}</button>}
            </fieldset>
          ))}
          <button className="secondary" type="button" disabled={scenarios.length >= 100} onClick={() => {
            onEdit();
            const scenario = emptyScenario(`S${nextId.current++}`);
            setScenarios((rows) => [...rows, scenario]);
          }}>Add scenario</button>
          <div className="field-control">
            <label htmlFor={`${formId}-target`}>Target scenario</label>
            <select id={`${formId}-target`} value={targetId} onChange={(e) => setTargetId(e.target.value)}>
              {scenarios.map(({ id, label }) => <option key={id} value={id}>{id}{label && ` · ${label}`}</option>)}
            </select>
          </div>
          <SaveError error={error} />
          <button type="submit">{saving ? 'Saving…' : 'Create report'}</button>
        </fieldset>
      </form>
      <SaveConfirmation receipt={confirmation} />
    </section>
  );
}
