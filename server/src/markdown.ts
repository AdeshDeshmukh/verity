import type { Observation, Scenario } from './evidence.js';
import type { ReportInput, VerificationInput } from './report-input.js';
import {
  displayValue, fieldLabels, outcomeLabels, recipeAdvisory, reviewRows, sourceLabel, statusLabels, verdictLabels,
} from './review.js';

type Snapshot = VerificationInput & { id: string; reportId: string; reportSnapshot: ReportInput };
type Warning = Snapshot['comparison']['warnings'][number];

// Markdown code spans need a delimiter longer than any literal run of ticks.
// Keep multiline fields on one physical line and escape table separators.
function span(line: string) {
  let width = 1;
  for (const match of line.matchAll(/`+/g)) width = Math.max(width, match[0].length + 1);
  const delimiter = '`'.repeat(width);
  const pad = line.startsWith('`') || line.endsWith('`') ? ' ' : '';
  return delimiter + pad + line + pad + delimiter;
}

// Escape raw text once. Even runs of backslashes keep a following table
// separator escapable. JSON evidence already has its own escaping.
function code(text: string) {
  return span(JSON.stringify(text).slice(1, -1).replaceAll('\\"', '"'));
}

function value(input: unknown) {
  return input === undefined ? displayValue(input) : span(displayValue(input));
}

function warningText(warning: Warning) {
  const prefix = warning.scenarioId ? code(warning.scenarioId) + ' · ' : '';
  if (warning.kind === 'output-contradicts-status') {
    return prefix + warning.run + ' status ' + warning.status + ' conflicts with its output. Expected ' +
      value(warning.expected) + ', observed ' + value(warning.actual) + '.';
  }
  const planned = warning.planned === undefined ? '' : ' Planned ' + value(warning.planned) + '.';
  return prefix + fieldLabels[warning.field] + ' changed. Original ' + value(warning.original) +
    ', candidate ' + value(warning.candidate) + '.' + planned;
}

function resultCell(observation: Observation, scenario?: Scenario, planned?: Scenario) {
  const lines = [
    statusLabels[observation.status],
    'Expected ' + value(scenario?.expected),
    'Actual ' + value('actual' in observation ? observation.actual : undefined),
  ];
  if (!scenario && planned) lines.push('Planned expected ' + value(planned.expected));
  if ('failure' in observation) lines.push(observation.failure.kind + ' · ' + code(observation.failure.detail));
  if ('note' in observation && observation.note) lines.push(code(observation.note));
  return lines.join('<br>');
}

function tableRow(...cells: string[]) {
  return '| ' + cells.map((cell) => cell.replaceAll('|', '\\|')).join(' | ') + ' |';
}

function conditions(label: string, run: Snapshot['original']) {
  const { dataset, environment, steps } = run.evidence;
  return '- **' + label + '** ' + code(run.revision) + ' · Dataset ' + code(dataset) +
    ' · Environment ' + value(environment) + ' · Steps ' + value(steps);
}

function testInput(scenario?: Scenario) {
  return scenario ? value(scenario.input) + ' · Reference ' + code(scenario.testReference) : 'Not recorded';
}

function issueLink(raw: string) {
  const url = new URL(raw);
  return '<' + url.href.replaceAll('>', '%3E').replaceAll('<', '%3C') + '>';
}

// No current report lookup, clock, database mutation or comparison rerun.
export function formatMarkdown(snapshot: Snapshot): string {
  const { reportSnapshot: report, comparison, original, candidate } = snapshot;
  const { target, totals, verdict, warnings } = comparison;
  const rows = reviewRows(snapshot, report.scenarios);
  const lines = [
    '## ' + code(report.project) + ' — ' + code(report.title), '',
    '**' + verdictLabels[verdict] + '** · ' + sourceLabel(snapshot), '',
    'Recorded passes ' + totals.original.passed + '/' + rows.length + ' → ' +
      totals.candidate.passed + '/' + rows.length + ' · Regressions ' + totals.outcomes.regression,
    '', '- Target ' + code(target.scenarioId) + ' · ' + target.assessment,
    '- Original ' + code(original.revision) + ' → Candidate ' + code(candidate.revision),
    '- Report ' + code(snapshot.reportId) + ' · Verification ' + code(snapshot.id),
  ];
  if ('issueUrl' in report && report.issueUrl) lines.push('- Issue ' + issueLink(report.issueUrl));
  const advisory = recipeAdvisory(snapshot, report.steps);
  if (advisory) lines.push('', '**Recipe note** · ' + advisory);
  if (warnings.length) lines.push('', '### Review warnings', '', ...warnings.map((w) => '- ' + warningText(w)));

  lines.push('', '### Scenario results', '', tableRow('Scenario', 'Original', 'Candidate', 'Outcome'),
    tableRow('---', '---', '---', '---'));
  const untested: string[] = [];
  const inputs: string[] = [];
  for (const { row, planned, baseline, proposed } of rows) {
    const id = code(row.scenarioId);
    const assertion = row.assertionMode === 'exact' ? 'Exact value' : 'Contributor judgment';
    const label = id + ' · ' + code(row.label) + '<br>' + (row.scenarioId === target.scenarioId ? 'Target · ' : '') + assertion;
    lines.push(tableRow(label, resultCell(row.original, baseline, planned),
      resultCell(row.candidate, proposed, planned), outcomeLabels[row.outcome]));

    for (const [side, observation] of [['Original', row.original], ['Candidate', row.candidate]] as const) {
      if (observation.status === 'pass') continue;
      if (observation.status === 'fail') {
        if (observation.failure.kind === 'setup') {
          untested.push('- ' + id + ' · ' + side + ' · setup failed · ' + code(observation.failure.detail));
        }
      } else {
        untested.push('- ' + id + ' · ' + side + ' · ' + statusLabels[observation.status] +
          (observation.note ? ' · ' + code(observation.note) : ''));
      }
    }
    const before = testInput(baseline);
    const after = testInput(proposed);
    const expected = testInput(planned);
    inputs.push('- ' + id + ' · ' + (before === after && before === expected ? before :
      'Planned ' + expected + ' · Original ' + before + ' · Candidate ' + after));
  }
  lines.push('', '### Untested cases', '', ...(untested.length ? untested : ['None.']),
    '', '### Reproduction', '', 'Observed problem — ' + code(report.observedProblem));
  if (report.prerequisites) lines.push('', 'Prerequisites — ' + code(report.prerequisites));
  lines.push('', ...report.steps.map((step, index) => (index + 1) + '. ' + code(step)));
  if (snapshot.source === 'computed-demo') {
    lines.push('', 'In Verity, open **Explore demo**, set the UTC end date to ' + code(snapshot.demo.endDate) +
      ' and choose **' + (snapshot.demo.candidateVariant === 'correct' ? 'Correct fix' : 'Incomplete fix') + '**.');
  }
  lines.push('', '### Test conditions', '', conditions('Original', original), conditions('Candidate', candidate),
    '', '### Scenario inputs', '', ...inputs);
  return lines.join('\n') + '\n';
}
