import { useState, type ReactNode } from 'react';
import type { VerificationInput } from '../../server/src/report-input.js';
import type { Observation, Scenario } from '../../server/src/evidence.js';
import {
  displayValue,
  outcomeLabels,
  reviewRows,
  statusLabels,
  verdictLabels,
} from '../../server/src/review.js';
import { Icon } from './Icon';

type Computed = Extract<VerificationInput, { source: 'computed-demo' }>;
type Row = Computed['comparison']['rows'][number];
type Series = 'original' | 'candidate' | 'diff';
const titles = { original: 'Original', candidate: 'Candidate', diff: 'Changed' };
const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

export type LiveControls = {
  baseline: boolean;
  playing: boolean;
  locked: boolean;
  focusId?: string;
  replay(): void;
  actions: ReactNode;
};

function mark(row: Row, side: Series) {
  if (side === 'diff') return row.outcome === 'preserved' ? 'same' : row.outcome;
  return row[side].status;
}

function symbol(kind: string) {
  switch (kind) {
    case 'pass':
    case 'fail':
    case 'resolved':
    case 'regression':
      return kind;
    case 'same':
      return 'preserved';
    default:
      return 'info';
  }
}

function output(value: unknown) {
  return value === true ? 'Included' : value === false ? 'Excluded' : displayValue(value);
}

function actual(observation: Observation) {
  return 'actual' in observation ? output(observation.actual) : statusLabels[observation.status];
}

function Cutoff({ demo, baseline }: { demo: Computed['demo']; baseline: boolean }) {
  const limit = Date.parse(demo.endDate) + (baseline ? 0 : 86400000);
  const inclusive = baseline || demo.candidateVariant === 'incomplete';
  return (
    <div className={inclusive ? 'cutoff' : 'cutoff excluded'}>
      <div className="spread">
        {baseline ? 'Start of end date' : 'Next midnight'}
        <Icon name="clock" />
      </div>
      <div className="boundary">
        <span className="rule" />
        <span className="pin" />
      </div>
      <div className="boundarylabel">{shortDate.format(limit)} · 00:00 UTC</div>
      <strong>{inclusive ? '≤ Included' : '< Excluded'}</strong>
    </div>
  );
}

function Inspector({
  result,
  entry,
  controls,
}: {
  result: Computed;
  entry: ReturnType<typeof reviewRows>[number];
  controls?: LiveControls;
}) {
  const { comparison, demo } = result;
  const { row, baseline, proposed } = entry;
  const originalOnly = controls?.baseline;
  const verdict = comparison.verdict;
  const fixed = comparison.rows.filter((item) => item.outcome === 'resolved').map((item) => item.scenarioId);
  const regressions = comparison.rows
    .filter((item) => item.outcome === 'regression')
    .map((item) => item.scenarioId);
  const summary = [
    fixed.length && fixed.join(', ') + ' fixed.',
    regressions.length && regressions.join(', ') + ' now failing.',
  ]
    .filter(Boolean)
    .join(' ');
  const observation = originalOnly ? row.original : row.candidate;
  const expected = originalOnly ? baseline?.expected : proposed?.expected;
  return (
    <aside className="block detail" aria-label="Scenario inspector">
      <div aria-live="polite">
        <div className="eyebrow">
          {originalOnly ? 'Baseline' : 'Verdict'}
          <Icon name={!originalOnly && verdict === 'verified' ? 'pass' : 'info'} />
        </div>
        <h2 className="verdict" data-status={originalOnly ? undefined : verdict}>
          {originalOnly ? 'Original filter' : verdictLabels[verdict]}
        </h2>
        <p className="sub">
          {originalOnly
            ? 'The filter stops at the start of the selected day.'
            : summary ||
              (verdict === 'original-bug-unconfirmed'
                ? 'The target failure did not reproduce.'
                : 'Check the recorded evidence.')}
        </p>
      </div>
      <hr />
      <div className="evidence" aria-live="polite" key={row.scenarioId}>
        <h3>
          {row.scenarioId} · {originalOnly ? statusLabels[observation.status] : outcomeLabels[row.outcome]}
        </h3>
        <p className="sub">{row.label} UTC</p>
        <dl className="facts">
          <div className="spread">
            <dt>Expected</dt>
            <dd>{output(expected)}</dd>
          </div>
          <div className="spread">
            <dt>Original</dt>
            <dd>{actual(row.original)}</dd>
          </div>
          {!originalOnly && (
            <div className="spread">
              <dt>Candidate</dt>
              <dd>{actual(row.candidate)}</dd>
            </div>
          )}
        </dl>
        <p className="text">
          {row.outcome === 'regression' && !originalOnly
            ? 'The fix includes midnight on the next day, one record too many.'
            : 'failure' in observation
              ? observation.failure.detail
              : row.outcome === 'resolved' && !originalOnly
                ? 'The fix restores the record missing from the original result.'
                : 'The record matches the expected date filter.'}
        </p>
      </div>
      <Cutoff demo={demo} baseline={!!originalOnly} />
      {!originalOnly && (
        <div className="spread">
          <span>Regressions</span>
          <strong>{comparison.totals.outcomes.regression}</strong>
        </div>
      )}
      <span className="source">Computed demo · synthetic data</span>
      {controls?.actions}
    </aside>
  );
}

export function Dashboard({
  result,
  scenarios,
  controls,
}: {
  result: Computed;
  scenarios: Scenario[];
  controls?: LiveControls;
}) {
  const { comparison } = result;
  // Keep the demo chronological while still matching each revision by ID.
  const lookup = new Map(reviewRows(result, scenarios).map((entry) => [entry.row.scenarioId, entry]));
  const rows = comparison.rows;
  const changes = rows.filter((row) => row.outcome !== 'preserved');
  const originalOnly = controls?.baseline;
  const [only, setOnly] = useState(false);
  const [hover, setHover] = useState<string>();
  const [chosen, setChosen] = useState<string>();
  const visible = only && !originalOnly && changes.length ? changes : rows;
  const preferred =
    controls?.focusId ??
    chosen ??
    (originalOnly
      ? comparison.target.scenarioId
      : (rows.find((row) => row.outcome === 'regression')?.scenarioId ?? comparison.target.scenarioId));
  const selected = (visible.find((row) => row.scenarioId === preferred) ?? visible[0]).scenarioId;
  const series: Series[] = originalOnly ? ['original'] : ['original', 'candidate', 'diff'];
  function choose(row: Row) {
    if (controls?.playing) controls.replay();
    if (row.outcome === 'preserved') setOnly(false);
    setChosen(row.scenarioId);
  }
  return (
    <div className="reviewing">
      <div className="split">
        <div className="stack">
          <div className="summary">
            {series.map((side) => {
              const total = side === 'diff' ? changes.length : comparison.totals[side].passed;
              return (
                <section key={side} className="metric">
                  <div className="spread">
                    {titles[side]}
                    <Icon name={side} />
                  </div>
                  <div className="num">
                    <span className="sr-only">{side === 'diff' ? total : total + ' of ' + rows.length}</span>
                    <span aria-hidden="true">
                      <b>{total}</b>
                      {side !== 'diff' && <small> / {rows.length}</small>}
                    </span>
                  </div>
                  <div className="marks" role="group" aria-label={titles[side] + ' scenario outcomes'}>
                    {rows.map((row) => {
                      const id = row.scenarioId;
                      const kind = mark(row, side);
                      const label = side === 'diff' ? outcomeLabels[row.outcome] : row[side].status;
                      return (
                        <button
                          key={id}
                          className={hover === id ? 'col linked' : 'col'}
                          aria-pressed={selected === id}
                          aria-label={[titles[side], id, label].join(', ')}
                          onClick={() => choose(row)}
                          onMouseEnter={() => setHover(id)}
                          onMouseLeave={() => setHover(undefined)}
                        >
                          <i className={kind}>
                            <Icon name={symbol(kind)} />
                          </i>
                          <span>
                            {id}
                            <span className="sr-only"> {label}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
            {originalOnly && (
              <section className="block baseline-note">
                <span className="eyebrow">Before the fix</span>
                <h2>Where does the day end?</h2>
                <p>
                  Midnight marks the start of the day. A filter that stops there misses later records on that
                  same date.
                </p>
              </section>
            )}
          </div>
          <section className="block matrix">
            <div className="spread">
              <h2>{originalOnly ? 'Original scenarios' : 'Scenario comparison'}</h2>
              {!originalOnly && changes.length > 0 && (
                <button
                  className="compact"
                  data-act="filter"
                  aria-pressed={only}
                  disabled={controls?.playing}
                  onClick={() => setOnly(!only)}
                >
                  <Icon name="diff" />
                  {only ? 'All scenarios' : 'Changes only'}
                </button>
              )}
              {controls && (
                <button
                  className="compact"
                  data-act="replay"
                  title="Replay the September 30 example"
                  disabled={controls.locked}
                  onClick={controls.replay}
                >
                  <Icon name={controls.playing ? 'stop' : 'play'} />
                  {controls.playing ? 'Stop replay' : 'Replay fix'}
                </button>
              )}
            </div>
            <table aria-label="Scenario comparison table">
              <thead>
                <tr>
                  <th>Time (UTC)</th>
                  <th>Original</th>
                  {!originalOnly && <th>Candidate</th>}
                  <th>Outcome</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => {
                  const id = row.scenarioId;
                  const { baseline, proposed } = lookup.get(id)!;
                  const [day, time] = row.label.split(' at ');
                  const outcome = originalOnly ? row.original.status : row.outcome;
                  return (
                    <tr
                      key={id}
                      data-selected={selected === id}
                      className={hover === id ? 'linked' : undefined}
                      onClick={() => choose(row)}
                      onMouseEnter={() => setHover(id)}
                      onMouseLeave={() => setHover(undefined)}
                    >
                      <th scope="row">
                        <button aria-pressed={selected === id}>
                          <b>{id}</b>
                          <span className="stamp">
                            {day}{' '}
                            <small>{time === 'midnight' ? '00:00' : time === 'noon' ? '12:00' : time}</small>
                          </span>
                        </button>
                      </th>
                      {(['original', 'candidate'] as const).map((side) => {
                        if (originalOnly && side === 'candidate') return null;
                        const recorded = row[side];
                        return (
                          <td key={side} className={side}>
                            {actual(recorded)}
                            <dl className="sr-only">
                              <dt>Expected</dt>
                              <dd>{displayValue((side === 'original' ? baseline : proposed)?.expected)}</dd>
                              <dt>Actual</dt>
                              <dd>{displayValue('actual' in recorded ? recorded.actual : undefined)}</dd>
                            </dl>
                          </td>
                        );
                      })}
                      <td data-status={outcome}>
                        {originalOnly ? statusLabels[row.original.status] : outcomeLabels[row.outcome]}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </div>
        <Inspector result={result} entry={lookup.get(selected)!} controls={controls} />
      </div>
    </div>
  );
}
