import { CalendarPage } from './CalendarPage';
import { Icon } from './Icon';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DemoParameters, DemoPreview } from '../../server/src/report-input.js';
import { ComparisonResults } from './Review';
import { SaveConfirmation, SaveError } from './SaveError';
import { errorMessage, previewDemo, UnknownSaveError } from './report-api';
import { saveDemoReport, saveDemoSnapshot } from './demo-save';
import { useSave } from './useSave';

const defaults: DemoParameters = { endDate: '2026-09-30', candidateVariant: 'incomplete' };
type Preview = { result: DemoPreview } | { error: string } | null;

function usePreview() {
  const [selection, setSelection] = useState(defaults);
  const [preview, setPreview] = useState<Preview>(null);
  const sequence = useRef(0);

  useEffect(() => {
    if (!selection.endDate) return;
    const controller = new AbortController();
    const current = sequence.current;
    function accept(value: Preview) {
      if (current === sequence.current && !controller.signal.aborted) setPreview(value);
    }
    previewDemo(selection, controller.signal).then(
      (result) => accept({ result }),
      (error) => accept({ error: errorMessage(error) }),
    );
    return () => controller.abort();
  }, [selection]);

  const run = useCallback((next: DemoParameters) => {
    // Invalidate outstanding replies immediately, including a reset to the same date.
    sequence.current++;
    setPreview(null);
    setSelection({ ...next });
  }, []);
  return { selection, preview, run };
}

type DemoProps = {
  reports: ReadonlyMap<string, string>;
  onReport(date: string, id: string): void;
  onClose(): void;
  onPreviewReady(): void;
};

export function Demo({ reports, onReport, onClose, onPreviewReady }: DemoProps) {
  const { selection, preview, run } = usePreview();
  const { endDate, candidateVariant } = selection;
  const [savedId, setSavedId] = useState<string>();
  const { saving, confirmation, save, error, clearError } = useSave('verifications', setSavedId);
  const reportId = reports.get(endDate);
  const result = preview && 'result' in preview ? preview.result : null;

  useEffect(() => {
    if (preview) onPreviewReady();
  }, [preview, onPreviewReady]);

  const [baseline, setBaseline] = useState(false);
  const [step, setStep] = useState<number | null>(null);
  const playing = step !== null;
  const locked = saving || !!confirmation;

  // Advance only once the server has returned the current preview.
  useEffect(() => {
    if (step === null || !result) return;
    const timer = window.setTimeout(() => {
      setBaseline(false);
      if (step < 2) setStep(step + 1);
      else {
        setStep(null);
        run({ ...defaults, candidateVariant: 'correct' });
      }
    }, 1650);
    return () => window.clearTimeout(timer);
  }, [step, result, run]);

  function replay() {
    if (playing) setStep(null);
    else if (!locked && !error) {
      select(defaults, true);
      setStep(0);
    }
  }

  function select(next: DemoParameters, originalOnly = false) {
    setStep(null);
    setBaseline(originalOnly);
    clearError();
    setSavedId(undefined);
    run(next);
  }

  function saveSnapshot() {
    if (!result || locked || playing || baseline || savedId) return;
    const origin = window.location.hash;
    void save(async (signal) => {
      let id = reportId;
      if (!id) {
        id = await saveDemoReport(endDate, signal);
        signal.throwIfAborted();
        onReport(endDate, id);
        // A navigation can precede the effect cleanup that aborts this save.
        if (window.location.hash !== origin) throw new DOMException('Left demo', 'AbortError');
      }
      return saveDemoSnapshot(id, selection, result, signal);
    });
  }

  const actions =
    baseline && result ? null : (
      <div className="demo-actions">
        {confirmation ? (
          <SaveConfirmation receipt={confirmation} />
        ) : savedId ? (
          <p role="status">
            Snapshot saved.{' '}
            <a href={`#/verifications/${savedId}`} target="_blank" rel="noopener">
              Open saved snapshot
            </a>
          </p>
        ) : (
          <button className="btn" disabled={!result || saving || playing} onClick={saveSnapshot}>
            <Icon name="save" />
            {saving ? 'Saving…' : error && reportId ? 'Resume save' : 'Save snapshot'}
          </button>
        )}
        {!savedId && !confirmation && <span className="muted">Preview until saved</span>}
      </div>
    );
  const prettyDate =
    endDate && Number.isFinite(Date.parse(endDate))
      ? new Date(endDate).toLocaleDateString('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
          timeZone: 'UTC',
        })
      : 'Choose date';
  const variant = baseline ? 'original' : candidateVariant;
  return (
    <section className="demo reviewing">
      <fieldset className="reviewhead" disabled={locked}>
        <div className="review-title">
          <span className="calendar" aria-hidden="true">
            <CalendarPage date={endDate} />
          </span>
          <div>
            <h1>Date filter review</h1>
            <div className="subtitle">
              Verity demo · Through
              <label className="date">
                {prettyDate} ⌄
                <input
                  aria-label="End date (UTC)"
                  type="date"
                  required
                  value={endDate}
                  onChange={(event) => select({ ...selection, endDate: event.target.value }, baseline)}
                />
              </label>{' '}
              UTC
            </div>
          </div>
        </div>
        <div
          className="seg"
          role="radiogroup"
          aria-label="Filter version"
          data-which={variant === 'original' ? 0 : variant === 'incomplete' ? 1 : 2}
        >
          {(['original', 'incomplete', 'correct'] as const).map((value) => (
            <label key={value}>
              <input
                type="radio"
                name="variant"
                checked={variant === value}
                onChange={() =>
                  select(
                    { ...selection, candidateVariant: value === 'original' ? candidateVariant : value },
                    value === 'original',
                  )
                }
              />
              {value === 'original' ? 'Original' : value === 'correct' ? 'Correct fix' : 'Incomplete fix'}
            </label>
          ))}
        </div>
      </fieldset>
      <SaveError error={error} reportId={reportId} />
      {Boolean(error) && reportId && (
        <p>
          The report is saved.{' '}
          {!(error instanceof UnknownSaveError) && (
            <a href={`#/reports/${reportId}`} target="_blank" rel="noopener">
              Check its history.{' '}
            </a>
          )}
          Resume with the same selection to recover an unconfirmed snapshot.
        </p>
      )}
      {!endDate ? (
        <p role="alert">Choose an end date to preview the filter.</p>
      ) : !preview ? (
        <p role="status">Comparing records…</p>
      ) : 'error' in preview ? (
        <div className="panel">
          <p role="alert" className="callout error">
            {preview.error}
          </p>
          <button onClick={() => select(selection, baseline)}>Retry preview</button>
        </div>
      ) : (
        <ComparisonResults
          result={preview.result}
          scenarios={preview.result.plan.scenarios}
          controls={{
            baseline,
            playing,
            locked: locked || Boolean(error),
            replay,
            actions,
            focusId: step === 2 ? 'S5' : playing ? 'S4' : undefined,
          }}
        />
      )}
      {!result && actions}
      <fieldset className="previewbar" disabled={locked}>
        <button className="compact" onClick={() => select(defaults)}>
          <Icon name="reset" />
          Reset demo
        </button>
      </fieldset>
      <button className="compact close-demo" disabled={saving} onClick={onClose}>
        <Icon name="back" />
        Back to workspace
      </button>
    </section>
  );
}
