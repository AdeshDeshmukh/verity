import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { prepareDemoPreview } from '../../server/src/report-input.js';
import { App } from './App';

const initial = { endDate: '2026-09-30', candidateVariant: 'incomplete' };
const nextDate = '2026-10-01';
const reportId = '123456789012345678901234';
const snapshotId = 'abcdef123456789012345678';
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const date = () => screen.getByLabelText<HTMLInputElement>('End date (UTC)');
const changeDate = (value: string) => fireEvent.change(date(), { target: { value } });
const correct = () => fireEvent.click(screen.getByLabelText('Correct fix'));
const reset = () => fireEvent.click(button('Reset demo'));
const regressionCount = () => screen.getByText('Regressions').parentElement?.querySelector('strong')?.textContent;
const reportReply = (endDate = initial.endDate, id = reportId) =>
  Response.json({ report: { id, mode: 'demo', endDate } }, { status: 201, headers: { Location: `/api/reports/${id}` } });
function snapshotReply(overrides: Record<string, unknown> = {}, locationId = snapshotId) {
  const { plan, ...result } = prepareDemoPreview(overrides.demo ?? initial);
  const reportSnapshot = { id: overrides.reportId ?? reportId, ...plan };
  const verification = { id: snapshotId, ...result, reportId, reportSnapshot, ...overrides };
  return Response.json({ verification }, { status: 201, headers: { Location: `/api/verifications/${locationId}` } });
}

function explore(handle: (path: string, body: typeof initial, signal: AbortSignal) => Response | Promise<Response>,
  confirm: () => Response | Promise<Response> = () => new Response(null, { status: 204 })) {
  const fetch = vi.fn(async (path: string, init: RequestInit) => {
    if (path === '/api/health') return Response.json({ status: 'ok', database: 'ready' });
    if (init.method === 'PUT') return confirm();
    if (init.method !== 'POST') return Response.json({ reports: [] });
    return handle(path, JSON.parse(String(init.body)), init.signal!);
  });
  vi.stubGlobal('fetch', fetch);
  render(<App />);
  fireEvent.click(button('Explore demo'));
  return fetch;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  window.history.replaceState(null, '', '#/');
});

it('explains equal totals with different failures, recomputes and resets without writing', async () => {
  const fetch = explore((_, body) => Response.json(prepareDemoPreview(body)));
  await screen.findByText('Regression detected');
  expect(screen.getByText('Computed demo · synthetic data')).toBeTruthy();
  expect(screen.getAllByText('4 of 5')).toHaveLength(2);
  expect(regressionCount()).toBe('1');
  expect(screen.getByLabelText('Original scenario outcomes').textContent).toContain('S4 failS5 pass');
  expect(screen.getByLabelText('Candidate scenario outcomes').textContent).toContain('S4 passS5 fail');
  const row = (id: string) => within(screen.getByRole('row', { name: new RegExp(id) }));
  expect(row('S4').getByText('Resolved')).toBeTruthy();
  expect(row('S5').getByText('Regression')).toBeTruthy();
  expect(row('S5').getAllByRole('cell')[1].textContent).toContain('ExpectedfalseActualtrue');
  correct();
  await screen.findByText('Verified for recorded scenarios');
  expect(screen.getByText('5 of 5')).toBeTruthy();
  expect(regressionCount()).toBe('0');
  expect(screen.getByLabelText('Candidate scenario outcomes').textContent).toContain('S4 passS5 pass');
  expect(row('S5').getAllByRole('cell')[1].textContent).toContain('ExpectedfalseActualfalse');
  changeDate(nextDate);
  await screen.findByText('Original bug unconfirmed');
  expect(screen.getAllByText('5 of 5')).toHaveLength(2);
  expect(regressionCount()).toBe('0');
  expect(row('S4').getByText('Preserved')).toBeTruthy();
  reset();
  await screen.findByText('Regression detected');
  expect(date().value).toBe(initial.endDate);
  expect(regressionCount()).toBe('1');
  expect(fetch.mock.calls.filter(([, init]) => init.method === 'POST')
    .map(([path, init]) => [path, JSON.parse(String(init.body))])).toEqual([
    ['/api/demo/run', initial], ['/api/demo/run', { ...initial, candidateVariant: 'correct' }],
    ['/api/demo/run', { endDate: nextDate, candidateVariant: 'correct' }], ['/api/demo/run', initial],
  ]);
});

it('drops old success and failure replies even after returning to the same date', async () => {
  const pending: { signal: AbortSignal; finish(response: Response): void }[] = [];
  explore((_, _body, signal) => new Promise((finish) => pending.push({ signal, finish })));
  changeDate(nextDate);
  expect(pending[0].signal.aborted).toBe(true);
  await act(async () => pending[1].finish(Response.json(prepareDemoPreview({ ...initial, endDate: nextDate }))));
  expect(screen.getByText('Original bug unconfirmed')).toBeTruthy();
  await act(async () => pending[0].finish(Response.json(prepareDemoPreview(initial))));
  expect(screen.queryByText('Regression detected')).toBeNull();
  reset();
  expect(screen.queryByText('Original bug unconfirmed')).toBeNull();
  expect(button('Save snapshot').disabled).toBe(true);
  correct();
  reset();
  await act(async () => pending[4].finish(Response.json(prepareDemoPreview(initial))));
  await act(async () => pending[2].finish(Response.json({}, { status: 500 })));
  await act(async () => pending[3].finish(Response.json(prepareDemoPreview({ ...initial, candidateVariant: 'correct' }))));
  expect(screen.getByText('Regression detected')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(button('Save snapshot').disabled).toBe(false);
});

it('saves October evidence even if the delayed September reply finishes just before Save', async () => {
  let finish!: (response: Response) => void;
  const september = new Promise<Response>((resolve) => { finish = resolve; });
  const october = { ...initial, endDate: nextDate };
  const submitted: unknown[] = [];
  explore((path, body) => {
    if (path === '/api/demo/run') {
      return body.endDate === initial.endDate ? september : Response.json(prepareDemoPreview(body));
    }
    submitted.push(body);
    return path === '/api/reports' ? reportReply(nextDate) : snapshotReply({ demo: october });
  });
  changeDate(nextDate);
  await screen.findByText('Original bug unconfirmed');
  await act(async () => finish(Response.json(prepareDemoPreview(initial))));
  expect(date().value).toBe(nextDate);
  expect(screen.getAllByText('5 of 5')).toHaveLength(2);
  fireEvent.click(button('Save snapshot'));
  await screen.findByText('Open saved snapshot');
  expect(submitted).toEqual([{ mode: 'demo', endDate: nextDate }, { mode: 'demo', candidateVariant: 'incomplete' }]);
});

it('keeps save disabled when the first September response arrives during a September reset', async () => {
  const pending: ((value: Response) => void)[] = [];
  explore(() => new Promise((resolve) => pending.push(resolve)));
  changeDate(nextDate);
  reset();
  await act(async () => pending[0](Response.json(prepareDemoPreview(initial))));
  expect(button('Save snapshot').disabled).toBe(true);
  expect(screen.queryByText('Regression detected')).toBeNull();
  await act(async () => pending[2](Response.json(prepareDemoPreview(initial))));
  await act(async () => pending[1](Response.json(prepareDemoPreview({ ...initial, endDate: nextDate }))));
  expect(screen.getByText('Regression detected')).toBeTruthy();
  expect(button('Save snapshot').disabled).toBe(false);
});

it('keeps failed previews retryable, refuses a mismatched reply and clears an empty date', async () => {
  let attempts = 0;
  explore((_, body) => {
    attempts++;
    if (attempts === 1) return Response.json({ message: 'Preview offline' }, { status: 503 });
    if (attempts === 2) return Response.json(prepareDemoPreview({ ...initial, endDate: nextDate }));
    return Response.json(prepareDemoPreview(body));
  });
  await screen.findByText('Preview offline');
  fireEvent.click(button('Retry preview'));
  await screen.findByText(/does not match/i);
  expect(button('Save snapshot').disabled).toBe(true);
  fireEvent.click(button('Retry preview'));
  await screen.findByText('Regression detected');
  changeDate('');
  expect(screen.queryByText('Regression detected')).toBeNull();
  expect(button('Save snapshot').disabled).toBe(true);
  expect(attempts).toBe(3);
});

it('stops before writing the snapshot if navigation precedes the report acknowledgement', async () => {
  let acknowledge!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => { acknowledge = resolve; });
  const fetch = explore((path, body) => path === '/api/demo/run' ? Response.json(prepareDemoPreview(body)) : pending);
  await screen.findByText('Regression detected');
  fireEvent.click(button('Save snapshot'));
  expect(button('Reset demo').matches(':disabled')).toBe(true);
  expect(date().matches(':disabled')).toBe(true);
  window.history.replaceState(null, '', '#/new');
  await act(async () => acknowledge(reportReply()));
  expect(fetch.mock.calls.filter(([path]) => path.endsWith('/verifications'))).toHaveLength(0);
});

it('does not attach a snapshot to a report acknowledged for another date', async () => {
  const fetch = explore((path, body) => path === '/api/demo/run'
    ? Response.json(prepareDemoPreview(body))
    : reportReply(nextDate));
  await screen.findByText('Regression detected');
  fireEvent.click(button('Save snapshot'));
  const warning = await screen.findByRole('alert');
  expect(within(warning).getByRole('link').getAttribute('href')).toBe('#/');
  expect(fetch.mock.calls.filter(([path]) => path.endsWith('/verifications'))).toHaveLength(0);
});

it.each([
  ['report', { reportId: snapshotId }],
  ['date', { demo: { ...initial, endDate: nextDate } }],
  ['variant', { demo: { ...initial, candidateVariant: 'correct' } }],
  ['source', { source: 'manual' }],
  ['missing parameters', { demo: undefined }],
  ['different comparison', { comparison: { verdict: 'verified' } }],
  ['different evidence', { candidate: { revision: 'demo:incomplete' } }],
  ['different saved plan', { reportSnapshot: { id: reportId, targetId: 'S5', scenarios: [] } }],
  ['ID inconsistent with Location', { id: reportId }],
] as const)('treats an inconsistent snapshot acknowledgement as uncertain (%s)', async (_, override) => {
  explore((path, body) => {
    if (path === '/api/demo/run') return Response.json(prepareDemoPreview(body));
    return path === '/api/reports' ? reportReply() : snapshotReply(override);
  });
  await screen.findByText('Regression detected');
  fireEvent.click(button('Save snapshot'));
  const warning = await screen.findByRole('alert');
  expect(warning.textContent).toContain('Save outcome unknown');
  expect(within(warning).getByRole('link').getAttribute('href')).toBe(`#/reports/${reportId}`);
  expect(screen.queryByText('Open saved snapshot')).toBeNull();
  expect(screen.getByText('Regression detected')).toBeTruthy();
});

it.each(['report', 'snapshot'])('reuses the same key after a lost %s reply and rotates it for a new snapshot', async (stage) => {
  let drop = true;
  const fetch = explore((path, body) => {
    if (path === '/api/demo/run') return Response.json(prepareDemoPreview(body));
    const creatingReport = path === '/api/reports';
    if (drop && creatingReport === (stage === 'report')) {
      drop = false;
      throw new TypeError('Reply lost after insert');
    }
    return creatingReport ? reportReply() : snapshotReply();
  });
  const keys = (path: string) => fetch.mock.calls.filter(([url, init]) => init.method === 'POST' && url === path)
    .map(([, init]) => new Headers(init.headers).get('Idempotency-Key'));
  const path = `/api/reports/${reportId}/verifications`;
  await screen.findByText('Regression detected');
  fireEvent.click(button('Save snapshot'));
  await screen.findByRole('alert');
  expect(keys('/api/reports')).toHaveLength(1);
  expect(keys(path)).toHaveLength(stage === 'report' ? 0 : 1);
  fireEvent.click(button(stage === 'report' ? 'Save snapshot' : 'Resume save'));
  await screen.findByText('Open saved snapshot');
  const reportKey = keys('/api/reports')[0];
  const snapshotKey = keys(path)[0];
  expect(reportKey).toBeTruthy();
  expect(snapshotKey).toBeTruthy();
  expect(reportKey).not.toBe(snapshotKey);
  expect(keys('/api/reports')).toEqual(stage === 'report' ? [reportKey, reportKey] : [reportKey]);
  expect(keys(path)).toEqual(stage === 'snapshot' ? [snapshotKey, snapshotKey] : [snapshotKey]);
  reset();
  await screen.findByText('Regression detected');
  fireEvent.click(button('Save snapshot'));
  await screen.findByText('Open saved snapshot');
  expect(keys(path).at(-1)).toBeTruthy();
  expect(keys(path).at(-1)).not.toBe(snapshotKey);
  expect(fetch.mock.calls.filter(([url, init]) => init.method === 'POST' && url.startsWith('/api/reports'))
    .every(([, init]) => new Headers(init.headers).get('Verity-Recovery') === 'pending')).toBe(true);
});

it('waits for confirmation before reset and opens a distinct second snapshot', async () => {
  let release!: (response: Response) => void;
  const held = new Promise<Response>((resolve) => { release = resolve; });
  const second = 'abcdef123456789012345679';
  let writes = 0;
  const fetch = explore((path, body) => {
    if (path === '/api/demo/run') return Response.json(prepareDemoPreview(body));
    if (path === '/api/reports') return reportReply();
    const id = ++writes === 1 ? snapshotId : second;
    return snapshotReply({ id }, id);
  }, () => held);
  await screen.findByText('Regression detected');
  fireEvent.click(button('Save snapshot'));
  await vi.waitFor(() => expect(fetch.mock.calls.some(([, init]) => init.method === 'PUT')).toBe(true));
  expect(button('Reset demo').closest('fieldset')?.disabled).toBe(true);
  expect(screen.queryByText('Open saved snapshot')).toBeNull();
  await act(async () => release(new Response(null, { status: 204 })));
  expect((await screen.findByText('Open saved snapshot')).getAttribute('href')).toBe('#/verifications/' + snapshotId);
  reset();
  await screen.findByText('Regression detected');
  fireEvent.click(button('Save snapshot'));
  expect((await screen.findByText('Open saved snapshot')).getAttribute('href')).toBe('#/verifications/' + second);
  expect(writes).toBe(2);
});

it('retries only confirmation after a saved demo loses its receipt', async () => {
  let attempts = 0;
  const fetch = explore((path, body) => {
    if (path === '/api/demo/run') return Response.json(prepareDemoPreview(body));
    return path === '/api/reports' ? reportReply() : snapshotReply();
  }, () => new Response(null, { status: ++attempts === 1 ? 503 : 204 }));
  await screen.findByText('Regression detected');
  fireEvent.click(button('Save snapshot'));
  await screen.findByText(/Confirmation failed/);
  expect(button('Reset demo').closest('fieldset')?.disabled).toBe(true);
  fireEvent.click(button('Retry confirmation'));
  await screen.findByText('Open saved snapshot');
  expect(attempts).toBe(2);
  expect(fetch.mock.calls.filter(([path]) => path.endsWith('/verifications'))).toHaveLength(1);
});

it('does not replay a stale demo key after a failed confirmation is completed in history', async () => {
  let attempts = 0;
  const fetch = explore((path, body) => {
    if (path === '/api/demo/run') return Response.json(prepareDemoPreview(body));
    return path === '/api/reports' ? reportReply() : snapshotReply();
  }, () => new Response(null, { status: ++attempts === 1 ? 503 : 204 }));
  await screen.findByText('Regression detected');
  fireEvent.click(button('Save snapshot'));
  await screen.findByText(/Confirmation failed/);
  fireEvent.click(button('Back to workspace'));
  // Simulate confirmation in another tab while the demo is unmounted.
  await window.fetch('/api/verifications/' + snapshotId + '/acknowledgement', { method: 'PUT' });
  fireEvent.click(button('Explore demo'));
  await screen.findByText('Regression detected');
  fireEvent.click(button('Save snapshot'));
  await screen.findByText('Open saved snapshot');
  const keys = fetch.mock.calls.filter(([url]) => url.endsWith('/verifications'))
    .map(([, init]) => new Headers(init.headers).get('Idempotency-Key'));
  expect(keys).toHaveLength(2);
  expect(keys[1]).not.toBe(keys[0]);
});

it('retains the retry key in memory if session storage is blocked', async () => {
  vi.stubGlobal('sessionStorage', { getItem() { throw new DOMException('Storage blocked'); } });
  let first = true;
  const fetch = explore((path, body) => {
    if (path === '/api/demo/run') return Response.json(prepareDemoPreview(body));
    if (path === '/api/reports') return reportReply(nextDate);
    if (first) {
      first = false;
      throw new TypeError('Reply lost');
    }
    return snapshotReply({ demo: { ...initial, endDate: nextDate } });
  });
  changeDate(nextDate);
  await screen.findByText('Original bug unconfirmed');
  fireEvent.click(button('Save snapshot'));
  await screen.findByRole('alert');
  fireEvent.click(button('Resume save'));
  await screen.findByText('Open saved snapshot');
  const keys = fetch.mock.calls.filter(([path]) => path.endsWith('/verifications'))
    .map(([, init]) => new Headers(init.headers).get('Idempotency-Key'));
  expect(keys[0]).toBeTruthy();
  expect(keys).toEqual([keys[0], keys[0]]);
});

it('keeps the in-memory key when a snapshot reply arrives after navigation and the view remounts', async () => {
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => { finish = resolve; });
  const request = (path: string, body: typeof initial) => {
    if (path === '/api/demo/run') return Response.json(prepareDemoPreview(body));
    return path === '/api/reports' ? reportReply() : pending;
  };
  const first = explore(request);
  await screen.findByText('Regression detected');
  fireEvent.click(button('Save snapshot'));
  await vi.waitFor(() => expect(first.mock.calls.at(-1)?.[0]).toContain('/verifications'));
  window.history.replaceState(null, '', '#/new');
  await act(async () => finish(snapshotReply()));
  expect(screen.queryByText('Open saved snapshot')).toBeNull();
  cleanup();
  window.history.replaceState(null, '', '#/');
  const retry = explore((path, body) => path.endsWith('/verifications') ? snapshotReply() : request(path, body));
  await screen.findByText('Regression detected');
  fireEvent.click(button('Save snapshot'));
  await screen.findByText('Open saved snapshot');
  const keys = (calls: [string, RequestInit][]) => calls
    .filter(([path, init]) => init.method === 'POST' && path.startsWith('/api/reports'))
    .map(([, init]) => new Headers(init.headers).get('Idempotency-Key'));
  expect(keys(retry.mock.calls)).toEqual(keys(first.mock.calls));
});

it('resumes a partial save using the acknowledged report only for its own date', async () => {
  const writes: unknown[] = [];
  const otherId = '987654321098765432109876';
  explore((path, body) => {
    if (path === '/api/demo/run') return Response.json(prepareDemoPreview(body));
    writes.push([path, body]);
    if (path === '/api/reports') {
      const id = body.endDate === nextDate ? otherId : reportId;
      return reportReply(body.endDate, id);
    }
    if (writes.length === 2) throw new TypeError('lost reply');
    const other = path.includes(otherId);
    return snapshotReply({ reportId: other ? otherId : reportId,
      demo: { endDate: other ? nextDate : initial.endDate, candidateVariant: body.candidateVariant } });
  });
  await screen.findByText('Regression detected');
  fireEvent.click(button('Save snapshot'));
  const warning = await screen.findByRole('alert');
  expect(warning.textContent).toContain('Save outcome unknown');
  expect(within(warning).getByRole('link').getAttribute('href')).toBe(`#/reports/${reportId}`);
  expect(writes).toHaveLength(2);
  fireEvent.click(button('Resume save'));
  const saved = await screen.findByRole('link', { name: 'Open saved snapshot' });
  expect(saved.getAttribute('href')).toBe(`#/verifications/${snapshotId}`);
  expect(saved.getAttribute('target')).toBe('_blank');
  correct();
  await screen.findByText('Verified for recorded scenarios');
  fireEvent.click(button('Save snapshot'));
  await screen.findByText('Open saved snapshot');
  changeDate(nextDate);
  await screen.findByText('Original bug unconfirmed');
  fireEvent.click(button('Save snapshot'));
  await screen.findByText('Open saved snapshot');
  const first = [`/api/reports/${reportId}/verifications`, { mode: 'demo', candidateVariant: 'incomplete' }];
  expect(writes).toEqual([
    ['/api/reports', { mode: 'demo', endDate: initial.endDate }], first, first,
    [`/api/reports/${reportId}/verifications`, { mode: 'demo', candidateVariant: 'correct' }],
    ['/api/reports', { mode: 'demo', endDate: nextDate }],
    [`/api/reports/${otherId}/verifications`, { mode: 'demo', candidateVariant: 'correct' }],
  ]);
});

it('links chart selection, filtered rows and the evidence inspector without changing the verdict', async () => {
  const fetch = explore((_, body) => Response.json(prepareDemoPreview(body)));
  const inspector = within(await screen.findByRole('complementary', { name: 'Scenario inspector' }));
  expect(inspector.getByText('S5 · Regression')).toBeTruthy();
  fireEvent.click(button('Changes only'));
  expect(screen.getAllByRole('row')).toHaveLength(3);
  fireEvent.click(button('Original, S4, fail'));
  expect(button('Candidate, S4, pass').getAttribute('aria-pressed')).toBe('true');
  expect(inspector.getByText('S4 · Resolved')).toBeTruthy();
  fireEvent.click(button('Candidate, S2, pass'));
  expect(screen.getAllByRole('row')).toHaveLength(6);
  expect(inspector.getByText('S2 · Preserved')).toBeTruthy();
  fireEvent.click(screen.getByRole('row', { name: /S5/ }));
  expect(inspector.getByText('S5 · Regression')).toBeTruthy();
  expect(inspector.getByText('Regression detected')).toBeTruthy();
  expect(fetch.mock.calls.filter(([, init]) => init.method === 'POST')).toHaveLength(1);
});

it('keeps Original read-only and cancels replay when the date changes', async () => {
  const fetch = explore((_, body) => Response.json(prepareDemoPreview(body)));
  await screen.findByText('Regression detected');
  fireEvent.click(button('Replay fix'));
  await screen.findByText('Original filter');
  expect(screen.queryByRole('button', { name: 'Save snapshot' })).toBeNull();
  expect(screen.queryByText('Regression detected')).toBeNull();
  expect(screen.getByText('S4 · Fail')).toBeTruthy();
  fireEvent.click(button('Stop replay'));
  expect(button('Replay fix')).toBeTruthy();
  fireEvent.click(button('Replay fix'));
  await screen.findByText('Original filter');
  changeDate(nextDate);
  await screen.findByText('Original filter');
  expect(button('Replay fix')).toBeTruthy();
  expect(screen.getByText('S4 · Pass')).toBeTruthy();
  correct();
  await screen.findByText('Original bug unconfirmed');
  expect(fetch.mock.calls.every(([path]) => !path.includes('verifications'))).toBe(true);
  expect(date().value).toBe(nextDate);
});

it('keeps the baseline view after a preview retry and respects reduced motion', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  let attempt = 0;
  explore((_, body) => ++attempt === 2
    ? Response.json({ message: 'Offline' }, { status: 503 })
    : Response.json(prepareDemoPreview(body)));
  await screen.findByText('Regression detected');
  expect(button('Motion off').getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(button('Motion off'));
  expect(button('Motion on').getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(screen.getByRole('radio', { name: 'Original' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Retry preview' }));
  await screen.findByText('Original filter');
  expect(screen.queryByRole('button', { name: 'Save snapshot' })).toBeNull();
  expect(screen.queryByText('Regression detected')).toBeNull();
  reset();
  await screen.findByText('Regression detected');
  expect(button('Save snapshot').disabled).toBe(false);
});
