import { Dashboard, type LiveControls } from './Dashboard';
import type { Observation, Scenario } from '../../server/src/evidence.js';
import type { VerificationInput } from '../../server/src/report-input.js';
import type { Verification } from './report-api';
import {
  displayValue,
  fieldLabels,
  outcomeLabels,
  recipeAdvisory,
  reviewRows,
  sourceLabel,
  statusLabels,
  verdictLabels,
} from '../../server/src/review.js';
import { MarkdownExport } from './MarkdownExport';

function ResultCell({
  observation,
  scenario,
  planned,
}: {
  observation: Observation;
  scenario?: Scenario;
  planned?: Scenario;
}) {
  return (
    <>
      <strong className="status" data-status={observation.status}>
        {statusLabels[observation.status]}
      </strong>
      <dl className="result-values">
        <div>
          <dt>Expected</dt>
          <dd>{displayValue(scenario?.expected)}</dd>
        </div>
        <div>
          <dt>Actual</dt>
          <dd>{displayValue('actual' in observation ? observation.actual : undefined)}</dd>
        </div>
        {!scenario && planned && (
          <div>
            <dt>Planned expected</dt>
            <dd>{displayValue(planned.expected)}</dd>
          </div>
        )}
      </dl>
      {'failure' in observation && (
        <p>
          {observation.failure.kind} · {observation.failure.detail}
        </p>
      )}
      {'note' in observation && observation.note && <p>{observation.note}</p>}
      {scenario && (
        <details>
          <summary>Test input</summary>
          <code>{displayValue(scenario.input)}</code>
          <p>Reference {scenario.testReference}</p>
        </details>
      )}
    </>
  );
}

function RunContext({ label, run }: { label: string; run: Verification['original'] }) {
  return (
    <div>
      <h3>{label}</h3>
      <dl className="metadata">
        <div>
          <dt>Revision</dt>
          <dd>
            <code>{run.revision}</code>
          </dd>
        </div>
        <div>
          <dt>Dataset</dt>
          <dd>{run.evidence.dataset}</dd>
        </div>
        <div>
          <dt>Environment</dt>
          <dd>
            {Object.entries(run.evidence.environment)
              .map(([key, value]) => `${key}: ${value}`)
              .join(' · ')}
          </dd>
        </div>
      </dl>
      <ol>
        {run.evidence.steps.map((step, index) => (
          <li key={index}>{step}</li>
        ))}
      </ol>
    </div>
  );
}

export function Review({ verification }: { verification: Verification }) {
  const { reportSnapshot } = verification;
  const advisory = recipeAdvisory(verification, reportSnapshot.steps);
  return (
    <>
      <section className="panel">
        <div className="review-actions">
          <a href={`#/reports/${verification.reportId}`}>Back to report</a>
          <span className="muted">Saved verification</span>
        </div>
        <h1>{reportSnapshot.title}</h1>
        <p className="muted">
          {reportSnapshot.project} · {sourceLabel(verification)}
        </p>
        {advisory && <div className="callout">
          <strong>Recipe note</strong> · {advisory}
          <ol>{reportSnapshot.steps.map((step, i) => <li key={i}>{step}</li>)}</ol>
        </div>}
        <MarkdownExport key={verification.id} id={verification.id} />
      </section>
      <ComparisonResults result={verification} scenarios={reportSnapshot.scenarios} />
    </>
  );
}

export function ComparisonResults({
  result,
  scenarios,
  controls,
}: {
  result: VerificationInput;
  scenarios: Scenario[];
  controls?: LiveControls;
}) {
  const { comparison, original, candidate } = result;
  const targetId = comparison.target.scenarioId;
  const rows = reviewRows(result, scenarios);
  return (
    <>
      {result.source === 'computed-demo' ? (
        <Dashboard result={result} scenarios={scenarios} controls={controls} />
      ) : (
        <section className="panel">
          <p className="verdict" role="status" data-status={comparison.verdict}>
            {verdictLabels[comparison.verdict]}
          </p>
          <div className="summary-grid">
            {(['original', 'candidate'] as const).map((side) => {
              const label = side === 'original' ? 'Original' : 'Candidate';
              return (
                <div key={side}>
                  <span>{label} recorded passes</span>
                  <strong>
                    {comparison.totals[side].passed} of {rows.length}
                  </strong>
                </div>
              );
            })}
            <div>
              <span>Regressions</span>
              <strong>{comparison.totals.outcomes.regression}</strong>
            </div>
          </div>
        </section>
      )}
      {!controls?.baseline && (
        <section className="panel conditions">
          <details open={result.source === 'manual'}>
            <summary>Run conditions and revisions</summary>
            <div className="run-grid">
              <RunContext label="Original" run={original} />
              <RunContext label="Candidate" run={candidate} />
            </div>
          </details>
          {result.source === 'computed-demo' && (
            <details>
              <summary>Detailed evidence and test inputs</summary>
              {rows.map(({ row, baseline, proposed, planned }) => (
                <section key={row.scenarioId}>
                  <h3>
                    {row.scenarioId} · {row.label} · {row.scenarioId === targetId && 'Target · '}Exact value
                  </h3>
                  <div className="run-grid">
                    <div>
                      Original <ResultCell observation={row.original} scenario={baseline} planned={planned} />
                    </div>
                    <div>
                      Candidate{' '}
                      <ResultCell observation={row.candidate} scenario={proposed} planned={planned} />
                    </div>
                  </div>
                </section>
              ))}
            </details>
          )}
        </section>
      )}
      {comparison.warnings.length > 0 && (
        <section className="panel callout">
          <h2>Review warnings</h2>
          <ul className="warnings">
            {comparison.warnings.map((warning, index) => (
              <li key={index}>
                {warning.kind === 'output-contradicts-status' ? (
                  <>
                    {warning.scenarioId} · {warning.run} status {warning.status} conflicts with its output.{' '}
                    Expected <code>{displayValue(warning.expected)}</code>, observed{' '}
                    <code>{displayValue(warning.actual)}</code>.
                  </>
                ) : (
                  <>
                    {warning.scenarioId && `${warning.scenarioId} · `}
                    {fieldLabels[warning.field]} changed. Original{' '}
                    <code>{displayValue(warning.original)}</code>, candidate{' '}
                    <code>{displayValue(warning.candidate)}</code>.
                    {warning.planned !== undefined && (
                      <>
                        {' '}
                        Planned <code>{displayValue(warning.planned)}</code>.
                      </>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {!controls?.baseline && result.source === 'manual' && (
        <section className="panel" aria-labelledby="results-heading">
          <h2 id="results-heading">Scenario results</h2>
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Scenario comparison table">
            <table>
              <thead>
                <tr>
                  <th scope="col">Scenario</th>
                  <th scope="col">Original</th>
                  <th scope="col">Candidate</th>
                  <th scope="col">Outcome</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ row, baseline, proposed, planned }) => (
                  <tr key={row.scenarioId}>
                    <th scope="row">
                      {row.scenarioId} · {row.label}
                      <small>
                        {row.scenarioId === targetId ? 'Target · ' : ''}
                        {row.assertionMode === 'exact' ? 'Exact value' : 'Contributor judgment'}
                      </small>
                    </th>
                    <td>
                      <ResultCell observation={row.original} scenario={baseline} planned={planned} />
                    </td>
                    <td>
                      <ResultCell observation={row.candidate} scenario={proposed} planned={planned} />
                    </td>
                    <td>
                      <span className="status" data-status={row.outcome}>
                        {outcomeLabels[row.outcome]}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
