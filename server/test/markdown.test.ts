import { marked } from 'marked';
import { describe, expect, it } from 'vitest';
import { prepareReport, prepareVerification } from '../src/report-input.js';
import { formatMarkdown } from '../src/markdown.js';

function fixture() {
  const endDate = '2026-09-30';
  const report = prepareReport({ mode: 'demo', endDate });
  const result = prepareVerification(report, { mode: 'demo', candidateVariant: 'incomplete' });
  const manual = prepareReport({
    mode: 'manual', project: 'Dates', title: 'Boundary check', observedProblem: 'Final day excluded.',
    issueUrl: 'https://example.org/issues/42', prerequisites: 'Use UTC', steps: ['Load data', 'Filter dates'],
    scenarios: report.scenarios, targetId: report.targetId,
  });
  return { manual, original: result.original, candidate: result.candidate };
}

function saved({ manual, original, candidate }: ReturnType<typeof fixture>) {
  return {
    id: '123456789012345678901234', reportId: '123456789012345678901235', reportSnapshot: manual,
    ...prepareVerification(manual, { mode: 'manual', original, candidate }),
  };
}

describe('snapshot Markdown', () => {
  it('uses the recorded verdict, source, revisions and failure details without recomputing or mutating', () => {
    const snapshot = saved(fixture());
    snapshot.comparison.verdict = 'needs-review';
    const before = structuredClone(snapshot);
    const text = formatMarkdown(snapshot);
    for (const item of ['Needs review', 'Manual evidence · contributor-reported', 'Dates', 'Boundary check',
      '<https://example.org/issues/42>', 'Final day excluded.', 'Use UTC', 'Load data', 'Filter dates',
      'demo:original', 'demo:incomplete', 'synthetic-date-boundaries-v1', 'reported-symptom',
      'A record on or before the end date was excluded.', snapshot.id, snapshot.reportId]) {
      expect(text).toContain(item);
    }
    expect(text).not.toContain('Computed demo');
    expect(text).toBe(formatMarkdown(snapshot));
    expect(snapshot).toEqual(before);
  });

  it('matches reversed definitions by ID and keeps a regression visible beside a changed expectation', () => {
    const data = fixture();
    data.candidate.evidence.scenarios[1].expected = null;
    data.candidate.evidence.scenarios.reverse();
    const text = formatMarkdown(saved(data));
    expect(text).toContain('Needs review');
    expect(text).toContain('expected output changed');
    expect(text).toMatch(/S2.*Expected `true`.*Expected `null`.*Inconclusive/);
    expect(text).toMatch(/S5.*Expected `false`.*Actual `true`.*Regression/);
    expect(text.indexOf('| `S4`')).toBeLessThan(text.indexOf('| `S5`'));
    expect(text.indexOf('| `S5`')).toBeLessThan(text.indexOf('| `S1`'));
  });

  it('distinguishes absent definitions, null, false and literal strings, including a missing planned check', () => {
    const data = fixture();
    const run = data.candidate.evidence;
    run.scenarios = run.scenarios.filter((row) => row.id !== 'S5');
    run.observations = run.observations.filter((row) => row.scenarioId !== 'S5');
    run.observations[0] = { scenarioId: 'S1', status: 'pass', actual: null };
    run.observations[1] = { scenarioId: 'S2', status: 'pass', actual: 'null' };
    const text = formatMarkdown(saved(data));
    expect(text).toMatch(/S5.*Missing.*Expected Not recorded.*Actual Not recorded.*Planned expected `false`/);
    expect(text).toContain('Actual `null`');
    expect(text).toContain('Actual `"null"`');
    expect(text).toContain('status pass conflicts with its output');
    expect(text).toMatch(/Untested cases[\s\S]*S5.*Candidate.*Missing/);
  });

  it('explains missing work for blocked, skipped and setup failures', () => {
    const data = fixture();
    data.original.evidence.observations[0] = { scenarioId: 'S1', status: 'blocked', note: 'No fixture' };
    data.candidate.evidence.observations[1] = { scenarioId: 'S2', status: 'skipped', note: 'No runtime' };
    data.candidate.evidence.observations[2] = {
      scenarioId: 'S3', status: 'fail', actual: null, failure: { kind: 'setup', detail: 'DB offline' },
    };
    const text = formatMarkdown(saved(data)).split('### Untested cases')[1];
    expect(text).toMatch(/S1.*Original.*Blocked.*No fixture/);
    expect(text).toMatch(/S2.*Candidate.*Skipped.*No runtime/);
    expect(text).toMatch(/S3.*Candidate.*setup.*DB offline/);
  });

  it.each(['\n', '\r', '\0', '\t'])('distinguishes the control character %j from its literal escape', (control) => {
    function render(detail: string) {
      const data = fixture();
      const row = data.original.evidence.observations[3];
      if (row.status !== 'fail') throw new Error('Missing target failure');
      row.failure.detail = detail;
      data.candidate.evidence.observations[0] = { scenarioId: 'S1', status: 'blocked', note: detail };
      return formatMarkdown(saved(data));
    }
    const escaped = JSON.stringify(control).slice(1, -1);
    const actual = render('one' + control + 'two');
    const literal = render('one' + escaped + 'two');
    expect(literal).not.toBe(actual);
    expect(actual).toContain('one' + escaped + 'two');
    expect(literal).toContain('one\\' + escaped + 'two');
    expect(actual.split('\n').filter((row) => row.startsWith('| '))).toHaveLength(7);
  });

  it('renders nested JSON, backslashes, pipes and ticks in the intended table cells', () => {
    const data = fixture();
    const row = data.original.evidence.observations[3];
    if (row.status !== 'fail') throw new Error('Missing target failure');
    row.failure.detail = 'left\\|`middle` | right';
    row.actual = { nested: ['a\\|b', '```', 'a\nb'] };
    const html = marked.parse(formatMarkdown(saved(data)), { async: false, gfm: true });
    const cells = html.split('<tbody>')[1].split('</tr>')[0].match(/<td>.*?<\/td>/gs)!;
    expect(cells).toHaveLength(4);
    expect(cells[1]).toContain('<code>left\\\\|`middle` | right</code>');
    expect(cells[1]).toContain('<code>{&quot;nested&quot;:[&quot;a\\\\|b&quot;,&quot;```&quot;,&quot;a\\nb&quot;]}</code>');
    expect(cells[3]).toBe('<td>Resolved</td>');
  });

  it('keeps pipes, multiline text, inline ticks and fences inside their original cells', () => {
    const data = fixture();
    const label = 'first | `code`\r\n```\n## Fake heading';
    for (const plan of [data.manual, data.original.evidence, data.candidate.evidence]) plan.scenarios[0].label = label;
    data.candidate.evidence.observations[0] = { scenarioId: 'S1', status: 'pass', actual: ['```|', 'a\nb'] };
    const text = formatMarkdown(saved(data));
    expect(text).not.toMatch(/^(## Fake heading|```)/m);
    expect(text).not.toContain('\r');
    const rows = text.split('\n').filter((line) => line.startsWith('| '));
    expect(rows).toHaveLength(7);
    for (const row of rows) expect(row.split(/(?<!\\)\|/)).toHaveLength(6);
    expect(rows.join('\n')).toContain('first \\| `code`\\r\\n```\\n## Fake heading');
  });
});

it('labels recipe drift separately from the saved verdict', () => {
  const snapshot = saved(fixture());
  const verdict = snapshot.comparison.verdict;
  expect(formatMarkdown(snapshot)).toContain('Both runs use different steps');
  snapshot.original.evidence.steps = snapshot.reportSnapshot.steps;
  expect(formatMarkdown(snapshot)).toContain('The candidate uses different steps');
  snapshot.candidate.evidence.steps = snapshot.reportSnapshot.steps;
  expect(formatMarkdown(snapshot)).not.toContain('Recipe note');
  snapshot.original.evidence.steps = ['Other'];
  expect(formatMarkdown(snapshot)).toContain('The original uses different steps');
  expect(snapshot.comparison.verdict).toBe(verdict);
});
