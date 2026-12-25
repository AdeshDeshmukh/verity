import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { prepareDemoPreview } from '../../server/src/report-input.js';
import type { ManualVerificationInput, Report, Verification } from './report-api';

const reportId = '123456789012345678901234';
const verificationId = 'fedcba987654321098765432';
const timestamp = '2026-12-25T10:30:00.000Z';
const report = {
  id: reportId, mode: 'manual', project: 'Date filter', title: 'Include the final day',
  observedProblem: 'The afternoon record is missing.', steps: ['Filter the sample records.'],
  prerequisites: '', targetId: 'S1', createdAt: timestamp, updatedAt: timestamp,
  scenarios: [
    { id: 'S1', label: 'Afternoon record', input: '15:00', expected: true, assertionMode: 'exact', testReference: 'S1' },
    { id: 'S2', label: 'Next midnight', input: '00:00 next day', expected: false, assertionMode: 'exact', testReference: 'S2' },
  ],
} satisfies Report;

const targetOriginal = {
  scenarioId: 'S1', status: 'fail', actual: false,
  failure: { kind: 'reported-symptom', detail: 'The afternoon record was excluded.' },
} as const;
const targetCandidate = { scenarioId: 'S1', status: 'pass', actual: true } as const;
const nextOriginal = { scenarioId: 'S2', status: 'pass', actual: false } as const;
const nextCandidate = {
  scenarioId: 'S2', status: 'fail', actual: true, failure: { kind: 'assertion', detail: 'Included the next day.' },
} as const;
const shared = {
  dataset: 'fixture-1', steps: report.steps, scenarios: report.scenarios, environment: { description: 'UTC' },
};
const saved = {
  id: verificationId, reportId, reportSnapshot: report, source: 'manual', createdAt: timestamp,
  original: { revision: 'before', evidence: { ...shared, observations: [targetOriginal, nextOriginal] } },
  candidate: { revision: 'after', evidence: { ...shared, observations: [targetCandidate, nextCandidate] } },
  comparison: {
    rows: [
      { scenarioId: 'S2', label: 'Next midnight', original: nextOriginal, candidate: nextCandidate, outcome: 'regression', assertionMode: 'exact' },
      { scenarioId: 'S1', label: 'Afternoon record', original: targetOriginal, candidate: targetCandidate, outcome: 'resolved', assertionMode: 'exact' },
    ],
    warnings: [],
    totals: {
      original: { passed: 1, failed: 1, incomplete: 0 },
      candidate: { passed: 1, failed: 1, incomplete: 0 },
      outcomes: { regression: 1, resolved: 1, 'still-failing': 0, preserved: 0, 'newly-tested': 0, inconclusive: 0 },
    },
    target: { scenarioId: 'S1', assessment: 'fixed' },
    verdict: 'regression-detected',
  },
} satisfies Verification;

function reply<T extends { id: string }>(kind: 'report' | 'verification', value: T) {
  return Response.json({ [kind]: value }, { status: 201, headers: { Location: '/api/' + kind + 's/' + value.id } });
}

function matchingReply(options: RequestInit, creating: boolean) {
  const body = JSON.parse(String(options.body));
  return creating ? reply('report', { ...report, ...body })
    : reply('verification', { ...saved, original: body.original, candidate: body.candidate });
}

function setPath(path: string) {
  window.history.replaceState(null, '', `#${path}`);
}

function fill(control: HTMLElement, value: string) {
  fireEvent.change(control, { target: { value } });
}

function fillReport() {
  fill(screen.getByLabelText('Project'), report.project);
  fill(screen.getByLabelText('Report title'), report.title);
  fill(screen.getByLabelText('Observed problem'), report.observedProblem);
  fill(screen.getByLabelText('Reproduction steps (one per line)'), report.steps[0]);
  fill(screen.getByLabelText('Scenario name'), 'Afternoon record');
  fill(screen.getByLabelText('Input', { exact: true }), '15:00');
  fill(screen.getByLabelText('Expected output'), 'true');
}

async function fillVerification() {
  const original = within(await screen.findByRole('group', { name: 'Original evidence' }));
  const candidate = within(screen.getByRole('group', { name: 'Candidate evidence' }));
  fill(original.getByLabelText('Revision'), 'before');
  fill(candidate.getByLabelText('Revision'), 'after');
  fill(original.getByLabelText('Dataset'), 'fixture-1');
  fill(original.getByLabelText('Environment'), 'UTC');
  fireEvent.click(screen.getByRole('button', { name: /Copy original/ }));
  const target = within(candidate.getByRole('group', { name: 'S1 · Afternoon record' }));
  fill(target.getByLabelText('Status'), 'pass');
  fill(target.getByLabelText('Actual output'), 'true');
  return target;
}

function mockApi(handler: (path: string, options?: RequestInit) => Response | Promise<Response>) {
  const fetch = vi.fn(async (path: string, options?: RequestInit) => path === '/api/health'
    ? Response.json({ status: 'ok', database: 'ready' })
    : handler(path, options));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setPath('/');
});

describe('report workflow', () => {
  it('selects the remaining scenario when the target is removed', () => {
    setPath('/new');
    mockApi(() => Response.json({}));
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Add scenario' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove S1' }));
    expect(screen.getByLabelText<HTMLSelectElement>('Target scenario').value).toBe('S2');
    expect(screen.queryByRole('button', { name: 'Remove S2' })).toBeNull();
  });

  it.each([['report', true], ['evidence', true], ['report', false], ['evidence', false]] as const)(
    'keeps the manual %s draft and confirmation state through demo reset (online %s)', async (kind, online) => {
      setPath(kind === 'report' ? '/new' : `/reports/${reportId}`);
      const fetch = mockApi((path, init) => {
        if (path !== '/api/demo/run') return Response.json({ report, verifications: [] });
        return online ? Response.json(prepareDemoPreview(JSON.parse(String(init?.body))))
          : Response.json({ message: 'Preview offline' }, { status: 503 });
      });
      render(<App />);
      if (kind === 'report') fillReport();
      else {
        await fillVerification();
        const candidate = within(screen.getByRole('group', { name: 'Candidate evidence' }));
        fill(candidate.getByLabelText('Revision'), 'changed');
      }
      fireEvent.click(screen.getByRole('button', { name: 'Explore demo' }));
      await screen.findByText(online ? 'Regression detected' : 'Preview offline');
      fireEvent.click(screen.getByRole('button', { name: 'Reset demo' }));
      await screen.findByText(online ? 'Regression detected' : 'Preview offline');
      fireEvent.click(screen.getByRole('button', { name: 'Back to workspace' }));
      if (kind === 'report') {
        expect(screen.getByLabelText<HTMLInputElement>('Report title').value).toBe(report.title);
        expect(screen.getByLabelText<HTMLInputElement>('Expected output').value).toBe('true');
      } else {
        const candidate = within(screen.getByRole('group', { name: 'Candidate evidence' }));
        expect(candidate.getByLabelText<HTMLInputElement>('Actual output').value).toBe('true');
        expect(candidate.getByRole('button', { name: 'Confirm result for S1' })).toBeTruthy();
        expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save verification' }).disabled).toBe(true);
      }
      expect(fetch.mock.calls.filter(([, options]) => options?.method === 'POST').map(([path]) => path))
        .toEqual(['/api/demo/run', '/api/demo/run']);
    });

  it('opens the report list, creates a report, saves evidence and reopens the same review after reload', async () => {
    setPath('/');
    const mockFetch = mockApi((path, options) => {
      if (options?.method === 'PUT') return new Response(null, { status: 204 });
      if (path === '/api/reports' && options?.method === 'POST') return reply('report', report);
      if (path === '/api/reports') return Response.json({ reports: [] });
      if (path === `/api/reports/${reportId}`) return Response.json({ report, verifications: [] });
      if (path.endsWith('/verifications') && options?.method === 'POST') return reply('verification', saved);
      if (path === `/api/verifications/${verificationId}`) return Response.json({ verification: saved });
      throw new Error(`Unexpected request ${path}`);
    });
    const app = render(<App />);
    expect(await screen.findByText(/No reports yet/)).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'New report' }));
    await screen.findByRole('heading', { name: 'New report' });
    fillReport();
    fireEvent.click(screen.getByRole('button', { name: 'Add scenario' }));
    const second = within(screen.getByRole('group', { name: 'S2' }));
    fill(second.getByLabelText('Scenario name'), 'Next midnight');
    fill(second.getByLabelText('Input', { exact: true }), '00:00 next day');
    fill(second.getByLabelText('Expected output'), 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Create report' }));

    const original = within(await screen.findByRole('group', { name: 'Original evidence' }));
    const candidate = within(screen.getByRole('group', { name: 'Candidate evidence' }));
    fill(original.getByLabelText('Revision'), 'before');
    fill(candidate.getByLabelText('Revision'), 'after');
    fill(original.getByLabelText('Dataset'), 'fixture-1');
    fill(original.getByLabelText('Environment'), 'UTC');
    fireEvent.click(screen.getByRole('button', { name: 'Copy original conditions to candidate' }));
    const originalTarget = within(original.getByRole('group', { name: 'S1 · Afternoon record' }));
    const candidateTarget = within(candidate.getByRole('group', { name: 'S1 · Afternoon record' }));
    const originalNext = within(original.getByRole('group', { name: 'S2 · Next midnight' }));
    const candidateNext = within(candidate.getByRole('group', { name: 'S2 · Next midnight' }));
    fill(originalTarget.getByLabelText('Status'), 'fail');
    fill(originalTarget.getByLabelText('Actual output'), 'false');
    fill(originalTarget.getByLabelText('Failure reason'), 'reported-symptom');
    fill(originalTarget.getByLabelText('Failure detail'), 'The afternoon record was excluded.');
    fill(candidateTarget.getByLabelText('Status'), 'pass');
    fill(candidateTarget.getByLabelText('Actual output'), 'true');
    fill(originalNext.getByLabelText('Status'), 'pass');
    fill(originalNext.getByLabelText('Actual output'), 'false');
    fill(candidateNext.getByLabelText('Status'), 'fail');
    fill(candidateNext.getByLabelText('Actual output'), 'true');
    fill(candidateNext.getByLabelText('Failure reason'), 'assertion');
    fill(candidateNext.getByLabelText('Failure detail'), 'Included the next day.');
    fireEvent.click(screen.getByRole('button', { name: 'Save verification' }));

    expect(await screen.findByText('Regression detected')).toBeTruthy();
    expect(window.location.hash).toBe(`#/verifications/${verificationId}`);
    const reportWrite = mockFetch.mock.calls.find(([path, init]) => path === '/api/reports' && init?.method === 'POST');
    const reportPayload = JSON.parse(String(reportWrite?.[1]?.body));
    expect(reportPayload).toEqual({
      mode: 'manual', project: report.project, title: report.title,
      observedProblem: report.observedProblem, steps: report.steps, prerequisites: report.prerequisites,
      targetId: report.targetId, scenarios: report.scenarios,
    });
    const save = mockFetch.mock.calls.find(([path, init]) => path.endsWith('/verifications') && init?.method === 'POST');
    const payload: ManualVerificationInput = JSON.parse(String(save?.[1]?.body));
    expect(payload).toEqual({ mode: 'manual', original: saved.original, candidate: saved.candidate });
    app.unmount();
    render(<App />);
    expect(await screen.findByText('Regression detected')).toBeTruthy();
    expect(screen.getByText('Manual evidence · contributor-reported', { exact: false })).toBeTruthy();
  });

  it.each(['report', 'verification'])('retries the same %s intent, rotates on edits and rejects wrong evidence', async (kind) => {
    const creating = kind === 'report';
    setPath(creating ? '/new' : '/reports/' + reportId);
    const requests: Headers[] = [];
    vi.stubGlobal('sessionStorage', { getItem() { throw new Error('blocked'); } });
    vi.stubGlobal('localStorage', { getItem() { throw new Error('blocked'); } });
    const fetch = mockApi((_path, options) => {
      if (options?.method === 'PUT') return new Response(null, { status: 204 });
      if (options?.method !== 'POST') return Response.json({ report, verifications: [], verification: saved });
      requests.push(new Headers(options.headers));
      if (requests.length === 1) throw new TypeError('lost response');
      if (requests.length === 2) return creating ? reply('report', report) : reply('verification', saved);
      return matchingReply(options, creating);
    });
    render(<App />);
    if (creating) fillReport();
    else await fillVerification();
    const submit = screen.getByRole('button', { name: creating ? 'Create report' : 'Save verification' });
    for (let i = 0; i < 2; i++) {
      fireEvent.click(submit);
      expect((await screen.findByRole('alert')).textContent).toContain('Save outcome unknown');
      expect(fetch.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false);
    }
    if (creating) fill(screen.getByLabelText('Report title'), 'Edited');
    else fill(screen.getByLabelText('Actual output'), 'false');
    fireEvent.click(submit);
    await vi.waitFor(() => expect(window.location.hash).toBe(creating ? '#/reports/' + reportId : '#/verifications/' + verificationId));
    const keys = requests.map((headers) => headers.get('Idempotency-Key'));
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
    expect(requests.every((headers) => headers.get('Verity-Recovery') === 'pending')).toBe(true);
    expect(fetch.mock.calls.filter(([, init]) => init?.method === 'PUT').map(([path]) => path))
      .toEqual(['/api' + window.location.hash.slice(1) + '/acknowledgement']);
  });

  it.each(['report', 'verification'])('holds a saved %s until confirmation and retries only the PUT', async (kind) => {
    const creating = kind === 'report';
    const origin = creating ? '/new' : '/reports/' + reportId;
    setPath(origin);
    let attempts = 0;
    const fetch = mockApi((_path, options) => {
      if (options?.method === 'POST') return matchingReply(options, creating);
      if (options?.method === 'PUT') return new Response(null, { status: ++attempts === 1 ? 503 : 204 });
      return Response.json({ report, verifications: [], verification: saved });
    });
    render(<App />);
    if (creating) fillReport();
    else await fillVerification();
    const button = screen.getByRole('button', { name: creating ? 'Create report' : 'Save verification' });
    fireEvent.click(button);
    await screen.findByText(/Confirmation failed/);
    expect(window.location.hash).toBe('#' + origin);
    expect(button.closest('fieldset')?.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Retry confirmation' }));
    await vi.waitFor(() => expect(window.location.hash).toBe(creating ? '#/reports/' + reportId : '#/verifications/' + verificationId));
    expect(attempts).toBe(2);
    expect(fetch.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
  });

  it('ignores late confirmation success after leaving the report form', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    setPath('/new');
    let finish!: (response: Response) => void;
    const held = new Promise<Response>((resolve) => { finish = resolve; });
    const fetch = mockApi((_path, init) => {
      if (init?.method === 'POST') return matchingReply(init, true);
      if (init?.method === 'PUT') return held;
      return Response.json({ reports: [] });
    });
    render(<App />);
    fillReport();
    fireEvent.click(screen.getByRole('button', { name: 'Create report' }));
    await vi.waitFor(() => expect(fetch.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(true));
    expect(window.location.hash).toBe('#/new');
    fireEvent.click(screen.getByRole('link', { name: 'Reports' }));
    await screen.findByText(/No reports yet/);
    await act(async () => finish(new Response(null, { status: 204 })));
    expect(window.location.hash).toBe('#/');
  });

  it('lets a new tab identify and confirm recovered writes from history without re-submission', async () => {
    setPath('/');
    const fetch = mockApi((path, options) => {
      if (options?.method === 'PUT') return new Response(null, { status: 204 });
      return path === '/api/reports' ? Response.json({ reports: [{ ...report, pending: true }] })
        : Response.json({ report, verifications: [{ id: verificationId, originalRevision: 'before', candidateRevision: 'after',
          createdAt: timestamp, verdict: 'verified', pending: true }] });
    });
    render(<App />);
    for (const name of [report.title, 'before → after']) {
      fireEvent.click(await screen.findByRole('button', { name: 'Confirm save' }));
      await screen.findByText('Save confirmed');
      if (name === report.title) fireEvent.click(screen.getByRole('link', { name }));
    }
    expect(fetch.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0);
    expect(fetch.mock.calls.filter(([, init]) => init?.method === 'PUT').map(([path]) => path))
      .toEqual(['/api/reports/' + reportId + '/acknowledgement', '/api/verifications/' + verificationId + '/acknowledgement']);
  });

  it('allows a failed receipt confirmation to be retried without writing another report', async () => {
    setPath('/');
    let attempts = 0;
    const fetch = mockApi((_path, init) => {
      if (init?.method !== 'PUT') return Response.json({ reports: [{ ...report, pending: true }] });
      return new Response(null, { status: ++attempts === 1 ? 503 : 204 });
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm save' }));
    await screen.findByText(/Confirmation failed/);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm save' }));
    await screen.findByText('Save confirmed');
    expect(attempts).toBe(2);
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('releases the report draft after a stalled save and opens history without replaying the write', async () => {
    setPath('/new');
    const deadline = new AbortController();
    const fetch = vi.fn(async (path: string, options: RequestInit) => {
      if (path === '/api/health') return Response.json({ status: 'ok', database: 'ready' });
      return new Promise<Response>((_resolve, reject) => {
        options.signal?.addEventListener('abort', () => reject(options.signal?.reason), { once: true });
      });
    });
    vi.stubGlobal('fetch', fetch);
    render(<App />);
    fillReport();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(deadline.signal);
    fireEvent.click(screen.getByRole('button', { name: 'Create report' }));
    expect(timeout).toHaveBeenCalledWith(5000);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Explore demo' }).disabled).toBe(true);
    deadline.abort(new DOMException('Elapsed', 'TimeoutError'));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Save outcome unknown');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Explore demo' }).disabled).toBe(false);
    const link = within(alert).getByRole('link');
    expect(link.getAttribute('href')).toBe('#/');
    expect(link.getAttribute('target')).toBe('_blank');
    expect((screen.getByLabelText('Report title') as HTMLInputElement).value).toBe(report.title);
    expect((screen.getByRole('button', { name: 'Create report' }) as HTMLButtonElement).disabled).toBe(false);
    expect(fetch.mock.calls.filter(([, init]) => init.method === 'POST')).toHaveLength(1);
  });

  it('cancels the client wait when leaving a pending save and ignores a late acknowledgement', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    setPath('/new');
    let finish!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => { finish = resolve; });
    const fetch = vi.fn(async (path: string, options: RequestInit) => {
      if (path === '/api/health') return Response.json({ status: 'ok', database: 'ready' });
      return options.method === 'POST' ? pending : Response.json({ reports: [] });
    });
    vi.stubGlobal('fetch', fetch);
    render(<App />);
    fillReport();
    fireEvent.click(screen.getByRole('button', { name: 'Create report' }));
    const post = fetch.mock.calls.find(([, init]) => init.method === 'POST');
    fireEvent.click(screen.getByRole('link', { name: 'Reports' }));
    await screen.findByText(/No reports yet/);
    expect(post?.[1].signal?.aborted).toBe(true);
    await act(async () => { finish(matchingReply(post![1], true)); });
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false);
    expect(window.location.hash).toBe('#/');
  });

  it.each(['report', 'verification'])('respects navigation before %s save cleanup runs', async (kind) => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const creating = kind === 'report';
    setPath(creating ? '/new' : `/reports/${reportId}`);
    let finish!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => { finish = resolve; });
    const fetch = mockApi((path, options) => {
      if (options?.method === 'POST') return pending;
      if (path === '/api/reports') return Response.json({ reports: [] });
      return Response.json({ report, verifications: [], verification: saved });
    });
    render(<App />);
    if (creating) fillReport();
    else await fillVerification();
    fireEvent.click(screen.getByRole('button', { name: creating ? 'Create report' : 'Save verification' }));
    const post = fetch.mock.calls.find(([, options]) => options?.method === 'POST');
    await act(async () => {
      window.location.hash = '/';
      expect(post?.[1]?.signal?.aborted).toBe(false);
      finish(matchingReply(post![1]!, creating));
    });
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false);
    expect(window.location.hash).toBe('#/');
    expect(await screen.findByText(/No reports yet/)).toBeTruthy();
  });

  it('keeps the verification draft and opens the correct history after a committed save loses its reply', async () => {
    setPath(`/reports/${reportId}`);
    const snapshots: ManualVerificationInput[] = [];
    const fetch = mockApi((_path, options) => {
      if (options?.method === 'POST') {
        snapshots.push(JSON.parse(String(options.body)));
        throw new TypeError('Connection closed after insert');
      }
      return Response.json({ report, verifications: [] });
    });
    render(<App />);
    const target = await fillVerification();
    fireEvent.click(screen.getByRole('button', { name: 'Save verification' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Save outcome unknown');
    const link = within(alert).getByRole('link');
    expect(link.getAttribute('href')).toBe(`#/reports/${reportId}`);
    expect(link.getAttribute('target')).toBe('_blank');
    expect((target.getByLabelText('Actual output') as HTMLTextAreaElement).value).toBe('true');
    expect(screen.getByDisplayValue('after')).toBeTruthy();
    expect(fetch.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(1);
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0].candidate.evidence.observations[0]).toEqual(targetCandidate);
  });

  it('preserves report inputs after an API error', async () => {
    setPath('/new');
    mockApi(() => Response.json({ message: 'Validation failed.', fields: [{ path: 'title', message: 'Check the title.' }] }, { status: 400 }));
    render(<App />);
    fillReport();
    fireEvent.click(screen.getByRole('button', { name: 'Create report' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Check the title.');
    expect(screen.queryByText(/Save outcome unknown/)).toBeNull();
    expect((screen.getByLabelText('Report title') as HTMLInputElement).value).toBe(report.title);
    expect((screen.getByLabelText('Expected output') as HTMLTextAreaElement).value).toBe('true');
  });

  it('keeps an oversized report editable and lets the corrected submission proceed', async () => {
    setPath('/new');
    let attempts = 0;
    mockApi((_path, init) => {
      if (init?.method === 'PUT') return new Response(null, { status: 204 });
      if (init?.method !== 'POST') return Response.json({ report, verifications: [] });
      attempts++;
      return matchingReply(init, true);
    });
    render(<App />);
    fillReport();
    const input = screen.getByLabelText<HTMLTextAreaElement>('Input', { exact: true });
    const submit = screen.getByRole('button', { name: 'Create report' });
    const tooLarge = 'é'.repeat(132000);
    fill(input, tooLarge);
    fireEvent.click(submit);
    expect((await screen.findByRole('alert')).textContent).toContain('256 KiB');
    expect(input.value).toBe(tooLarge);
    expect(attempts).toBe(0);
    fill(input, '15:00');
    fireEvent.click(submit);
    await screen.findByRole('heading', { name: 'Saved verifications' });
    expect(attempts).toBe(1);
  });

  it('keeps both runs editable after a 413 and submits only the corrected verification', async () => {
    setPath(`/reports/${reportId}`);
    const submissions: ManualVerificationInput[] = [];
    mockApi((path, init) => {
      if (init?.method === 'PUT') return new Response(null, { status: 204 });
      if (path === `/api/verifications/${verificationId}`) return Response.json({ verification: saved });
      if (init?.method !== 'POST') return Response.json({ report, verifications: [] });
      const body = String(init.body);
      submissions.push(JSON.parse(body));
      if (new TextEncoder().encode(body).length > 256 * 1024) {
        return Response.json({ message: 'The JSON body exceeds 256 KB.' }, { status: 413 });
      }
      return matchingReply(init, false);
    });
    render(<App />);
    const target = await fillVerification();
    const original = within(screen.getByRole('group', { name: 'Original evidence' }));
    const candidate = within(screen.getByRole('group', { name: 'Candidate evidence' }));
    fill(original.getAllByLabelText('Status')[0], 'fail');
    fill(original.getByLabelText('Actual output'), 'false');
    fill(original.getByLabelText('Failure reason'), 'reported-symptom');
    fill(original.getByLabelText('Failure detail'), targetOriginal.failure.detail);
    const output = target.getByLabelText<HTMLTextAreaElement>('Actual output');
    const submitButton = screen.getByRole('button', { name: 'Save verification' });
    fill(output, JSON.stringify('é'.repeat(524288)));
    fireEvent.click(submitButton);
    expect((await screen.findByRole('alert')).textContent).toContain('1024 KiB');
    expect(submissions).toHaveLength(0);
    // A proxy may enforce a lower limit than the app. Preserve the remote 413 recovery path.
    const tooLarge = JSON.stringify('x'.repeat(256 * 1024));
    fill(output, tooLarge);
    const submit = screen.getByRole('button', { name: 'Save verification' });
    fireEvent.click(submit);

    expect((await screen.findByRole('alert')).textContent).toContain('256 KB');
    expect(screen.queryByText(/Save outcome unknown/)).toBeNull();
    expect(submissions).toHaveLength(1);
    expect(original.getByLabelText<HTMLInputElement>('Revision').value).toBe('before');
    expect(candidate.getByLabelText<HTMLInputElement>('Revision').value).toBe('after');
    expect(original.getByLabelText<HTMLTextAreaElement>('Actual output').value).toBe('false');
    expect(output.value).toBe(tooLarge);
    expect(output.matches(':disabled')).toBe(false);

    fill(output, 'true');
    fireEvent.click(submit);
    await screen.findByText('Saved verification');
    expect(submissions).toHaveLength(2);
    expect(submissions[1].original).toEqual(submissions[0].original);
    expect(submissions[1].original.evidence.observations[0]).toEqual(targetOriginal);
    expect(submissions[1].candidate.evidence.observations[0]).toEqual(targetCandidate);
  });

  it('copies conditions without copying observed outcomes and retains evidence after a failed save', async () => {
    setPath(`/reports/${reportId}`);
    const fetch = mockApi((path) => path.endsWith('/verifications')
      ? Response.json({ message: 'MongoDB is unavailable.' }, { status: 503 })
      : Response.json({ report, verifications: [] }));
    render(<App />);
    const original = within(await screen.findByRole('group', { name: 'Original evidence' }));
    const candidate = within(screen.getByRole('group', { name: 'Candidate evidence' }));
    fill(original.getByLabelText('Revision'), 'before');
    fill(candidate.getByLabelText('Revision'), 'after');
    fill(original.getByLabelText('Dataset'), 'fixture-1');
    fill(original.getByLabelText('Environment'), 'UTC');
    const target = within(original.getByRole('group', { name: 'S1 · Afternoon record' }));
    fill(target.getByLabelText('Status'), 'pass');
    fill(target.getByLabelText('Actual output'), 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Copy original conditions to candidate' }));
    expect((candidate.getByLabelText('Dataset') as HTMLInputElement).value).toBe('fixture-1');
    const otherTarget = within(candidate.getByRole('group', { name: 'S1 · Afternoon record' }));
    expect((otherTarget.getByLabelText('Status') as HTMLSelectElement).value).toBe('missing');
    fireEvent.click(screen.getByRole('button', { name: 'Save verification' }));
    expect((await screen.findByRole('alert')).textContent).toContain('MongoDB is unavailable.');
    expect(within(screen.getByRole('alert')).getByRole('link').getAttribute('href')).toBe(`#/reports/${reportId}`);
    expect((target.getByLabelText('Actual output') as HTMLTextAreaElement).value).toBe('true');
    expect((candidate.getByLabelText('Revision') as HTMLInputElement).value).toBe('after');
    expect(fetch).toHaveBeenCalledWith(`/api/reports/${reportId}/verifications`, expect.objectContaining({ method: 'POST' }));
  });

  it('requires fresh candidate results after copying over a filled run and after a revision change', async () => {
    setPath(`/reports/${reportId}`);
    const fetch = mockApi((path, init) => {
      if (init?.method === 'PUT') return new Response(null, { status: 204 });
      if (path.endsWith('/verifications')) return matchingReply(init!, false);
      if (path === `/api/verifications/${verificationId}`) return Response.json({ verification: saved });
      return Response.json({ report, verifications: [] });
    });
    render(<App />);
    const original = within(await screen.findByRole('group', { name: 'Original evidence' }));
    const candidate = within(screen.getByRole('group', { name: 'Candidate evidence' }));
    for (const side of [original, candidate]) {
      fill(side.getByLabelText('Revision'), side === original ? 'before' : 'after');
      fill(side.getByLabelText('Dataset'), 'fixture-1');
      fill(side.getByLabelText('Environment'), side === original ? 'UTC' : 'IST');
      fill(side.getAllByLabelText('Status')[0], 'pass');
      fill(side.getByLabelText('Actual output'), 'true');
      fill(side.getAllByLabelText('Status')[1], 'blocked');
    }
    const copy = screen.getByRole('button', { name: /Copy original/ });
    const save = screen.getByRole('button', { name: 'Save verification' }) as HTMLButtonElement;
    fireEvent.click(copy);
    fireEvent.click(copy);
    expect(save.disabled).toBe(true);
    expect(original.queryByText(/Confirm result/)).toBeNull();
    expect(candidate.getAllByText(/Confirm result/)).toHaveLength(2);
    expect((candidate.getByLabelText('Actual output') as HTMLTextAreaElement).value).toBe('true');
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
    for (const button of candidate.getAllByText(/Confirm result/)) fireEvent.click(button);
    fireEvent.click(copy);
    expect(save.disabled).toBe(false);
    fill(candidate.getByLabelText('Revision'), 'updated');
    expect(candidate.getAllByText(/Confirm result/)).toHaveLength(2);
    fill(candidate.getAllByLabelText('Status')[1], 'missing');
    fireEvent.click(candidate.getByText(/Confirm result/));
    fireEvent.click(save);
    expect(await screen.findByText('Regression detected')).toBeTruthy();
  });

  it('invalidates just the edited row, including changes copied from the original', async () => {
    setPath(`/reports/${reportId}`);
    mockApi(() => Response.json({ report, verifications: [] }));
    render(<App />);
    const original = within(await screen.findByRole('group', { name: 'Original evidence' }));
    const candidate = within(screen.getByRole('group', { name: 'Candidate evidence' }));
    const target = within(candidate.getByRole('group', { name: /S1 · Afternoon/ }));
    const other = within(candidate.getByRole('group', { name: /S2 · Next/ }));
    fill(target.getByLabelText('Status'), 'pass');
    fill(target.getByLabelText('Actual output'), 'true');
    fill(other.getByLabelText('Status'), 'blocked');
    fill(target.getByLabelText('Expected output'), 'null');
    expect(other.queryByText(/Confirm result/)).toBeNull();
    fireEvent.click(target.getByText(/Confirm result/));
    fireEvent.click(screen.getByRole('button', { name: /Copy original/ }));
    expect(target.getByText(/Confirm result/)).toBeTruthy();
    expect(other.queryByText(/Confirm result/)).toBeNull();
    fill(target.getByLabelText('Status'), 'missing');
    fill(target.getByLabelText('Status'), 'pass');
    expect((target.getByLabelText('Actual output') as HTMLTextAreaElement).value).toBe('');
    expect(target.queryByText(/Confirm result/)).toBeNull();
    fill(original.getByLabelText('Dataset'), 'new fixture');
    expect(original.queryByText(/Confirm result/)).toBeNull();
  });

  it('cannot revive an earlier actual output by switching through a blocked result', async () => {
    setPath(`/reports/${reportId}`);
    mockApi(() => Response.json({ report, verifications: [] }));
    render(<App />);
    const original = within(await screen.findByRole('group', { name: 'Original evidence' }));
    const row = within(original.getByRole('group', { name: /S1 · Afternoon/ }));
    const status = row.getByLabelText('Status');
    fill(status, 'pass');
    fill(row.getByLabelText('Actual output'), 'true');
    fill(original.getByLabelText('Steps used'), 'Run a different test');
    expect(row.getByText(/Confirm result/)).toBeTruthy();
    fill(status, 'blocked');
    fill(row.getByLabelText('Note (optional)'), 'New data missing');
    fill(status, 'pass');
    expect((row.getByLabelText('Actual output') as HTMLTextAreaElement).value).toBe('');
  });

  it('ignores object key order and marks a changed test reference on the original only', async () => {
    setPath(`/reports/${reportId}`);
    const scenario = { ...report.scenarios[0], input: { first: 1, second: 2 } };
    mockApi(() => Response.json({ report: { ...report, scenarios: [scenario] }, verifications: [] }));
    render(<App />);
    const original = within(await screen.findByRole('group', { name: 'Original evidence' }));
    fill(original.getByLabelText('Status'), 'blocked');
    fill(original.getByLabelText('Input'), '{"second":2,"first":1}');
    expect(screen.queryByText(/Confirm result/)).toBeNull();
    fill(original.getByLabelText('Test reference'), 'Other test');
    expect(original.getByText(/Changed test reference/)).toBeTruthy();
    expect(screen.getAllByText(/Confirm result/)).toHaveLength(1);
  });

  it('rejects unsafe and malformed JSON locally and lets the author explicitly choose literal text', async () => {
    setPath('/new');
    const fetch = mockApi(() => Response.json({ message: 'Check the title.' }, { status: 400 }));
    render(<App />);
    fillReport();
    const save = screen.getByRole('button', { name: 'Create report' });
    const expected = screen.getByLabelText('Expected output');
    const invalidNumbers = ['1e400', '9007199254740993', '1e-400', '-0', '1.0000000000000001', '0.10000000000000001'];
    const inputs = invalidNumbers.flatMap(token => [token, `{"items":[${token}]}`]);
    for (const invalid of [...inputs, '{"value":']) {
      fill(expected, invalid);
      fireEvent.click(save);
      expect((await screen.findByRole('alert')).textContent).toContain('S1 expected output');
      expect(fetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
    }
    fill(expected, 'null');
    fill(screen.getByLabelText('Format for expected output'), 'text');
    fill(screen.getByLabelText('Format for input'), 'json');
    fill(screen.getByLabelText('Input'), 'true');
    fireEvent.click(save);
    await screen.findByText(/Check the title/);
    const post = fetch.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(String(post?.[1]?.body)).scenarios[0]).toMatchObject({ input: true, expected: 'null' });
  });

  it.each([
    { expected: null, token: '1e400' },
    { expected: 0, token: '1e-400' },
    { expected: 0, token: '-0' },
    { expected: 1, token: '1.0000000000000001' },
    { expected: 0.1, token: '0.10000000000000001' },
  ])('blocks $token before it can be sent as a matching $expected', async ({ expected, token }) => {
    setPath(`/reports/${reportId}`);
    const exactReport = { ...report, scenarios: [{ ...report.scenarios[0], expected }] };
    const fetch = mockApi((path) => path.endsWith('/verifications')
      ? Response.json({ message: 'Rejected' }, { status: 400 })
      : Response.json({ report: exactReport, verifications: [] }));
    render(<App />);
    const candidate = await fillVerification();
    fill(candidate.getByLabelText('Actual output'), token);
    const save = screen.getByRole('button', { name: 'Save verification' });
    fireEvent.click(save);
    expect((await screen.findByRole('alert')).textContent).toContain('Candidate S1 actual output');
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
    fill(candidate.getByLabelText('Actual output'), JSON.stringify(expected));
    fireEvent.click(save);
    await screen.findByText('Rejected');
    const post = fetch.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(String(post?.[1]?.body)).candidate.evidence.observations[0].actual).toBe(expected);
  });

  it('marks zero changing to negative zero stale even before saving', async () => {
    setPath(`/reports/${reportId}`);
    const exactReport = { ...report, scenarios: [{ ...report.scenarios[0], expected: 0 }] };
    mockApi(() => Response.json({ report: exactReport, verifications: [] }));
    render(<App />);
    const target = await fillVerification();
    fill(target.getByLabelText('Actual output'), '0');
    fill(target.getByLabelText('Expected output'), '0.00');
    expect(target.queryByText(/Confirm result/)).toBeNull();
    fill(target.getByLabelText('Expected output'), '-0');
    expect(target.getByText(/Confirm result/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Save verification' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows a separate recipe advisory with the saved steps when both runs drift', async () => {
    setPath(`/verifications/${verificationId}`);
    mockApi(() => Response.json({ verification: {
      ...saved, reportSnapshot: { ...report, steps: ['Follow the original recipe'] },
    } }));
    render(<App />);
    expect(await screen.findByText(/Both runs use different steps/)).toBeTruthy();
    expect(screen.getByText('Follow the original recipe')).toBeTruthy();
    expect(screen.getByText('Regression detected')).toBeTruthy();
  });

  it('uses the server verdict and orders the target before the regression with observed expected and actual values', async () => {
    setPath(`/verifications/${verificationId}`);
    mockApi(() => Response.json({ verification: {
      ...saved,
      comparison: {
        ...saved.comparison, verdict: 'needs-review', warnings: [{
          kind: 'output-contradicts-status', field: 'actual', scenarioId: 'S2',
          run: 'candidate', status: 'pass', expected: false, actual: true,
        }],
      },
    } }));
    render(<App />);
    const result = within(await screen.findByRole('table'));
    const [, targetRow, regressionRow] = result.getAllByRole('row');
    expect(targetRow.textContent).toContain('S1 · Afternoon record');
    expect(regressionRow.textContent).toContain('S2 · Next midnight');
    const [, candidateCell] = within(regressionRow).getAllByRole('cell');
    expect(candidateCell.textContent).toContain('ExpectedfalseActualtrue');
    expect(screen.getByText('Needs review')).toBeTruthy();
    expect(screen.getByText(/status pass conflicts with its output/)).toBeTruthy();
    expect(screen.queryByText('Verified for recorded scenarios')).toBeNull();
  });

  it('shows the expected value from each revision when an expectation changes', async () => {
    setPath(`/verifications/${verificationId}`);
    mockApi(() => Response.json({ verification: {
      ...saved,
      candidate: {
        ...saved.candidate,
        evidence: {
          ...saved.candidate.evidence,
          scenarios: saved.candidate.evidence.scenarios.map((scenario) =>
            scenario.id === 'S2' ? { ...scenario, expected: null } : scenario,
          ),
        },
      },
      comparison: {
        ...saved.comparison,
        verdict: 'needs-review',
        rows: saved.comparison.rows.map((row) =>
          row.scenarioId === 'S2' ? { ...row, outcome: 'inconclusive' } : row,
        ),
        totals: {
          ...saved.comparison.totals,
          outcomes: { ...saved.comparison.totals.outcomes, regression: 0, inconclusive: 1 },
        },
        warnings: [{
          kind: 'condition-changed', field: 'expected', scenarioId: 'S2',
          planned: false, original: false, candidate: null,
        }],
      },
    } }));
    render(<App />);

    const row = await screen.findByRole('row', { name: /S2 · Next midnight/ });
    const [originalCell, candidateCell, outcomeCell] = within(row).getAllByRole('cell');
    expect(originalCell.textContent).toContain('ExpectedfalseActualfalse');
    expect(candidateCell.textContent).toContain('ExpectednullActualtrue');
    expect(outcomeCell.textContent).toBe('Inconclusive');
    expect(screen.getByText('Needs review')).toBeTruthy();
  });
});

describe('Markdown on a saved verification', () => {
  const path = '/api/verifications/' + verificationId + '/markdown';
  const text = '## Dates\n\n**Regression detected**\n\n| `S5` | `a\\|b` |\n';
  const reply = (location = path) => new Response(text, {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'Content-Location': location },
  });

  function open(load: () => Response | Promise<Response>) {
    setPath('/verifications/' + verificationId);
    const fetch = mockApi((url) => url === path ? load() : Response.json({ verification: saved }));
    render(<App />);
    return fetch;
  }

  it('shows exactly the selectable server text and copies it without a second fetch', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const fetch = open(() => reply());
    const toggle = await screen.findByRole('button', { name: 'Export Markdown' });
    expect(fetch.mock.calls.some(([url]) => url === path)).toBe(false);
    fireEvent.click(toggle);
    const preview = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Markdown preview' });
    expect(preview.readOnly).toBe(true);
    expect(preview.value).toBe(text);
    fireEvent.click(screen.getByRole('button', { name: 'Copy Markdown' }));
    await screen.findByText('Markdown copied.');
    expect(writeText).toHaveBeenCalledWith(preview.value);
    expect(fetch.mock.calls.filter(([url]) => url === path)).toHaveLength(1);
  });

  it.each(['denied', 'unavailable'])('selects the preview for manual copying if clipboard access is %s', async (state) => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    vi.stubGlobal('navigator', state === 'denied' ? { clipboard: { writeText } } : {});
    open(() => reply());
    fireEvent.click(await screen.findByRole('button', { name: 'Export Markdown' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Copy Markdown' }));
    await screen.findByText(/copy the selected text/i);
    const preview = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Markdown preview' });
    expect(document.activeElement).toBe(preview);
    expect(preview.selectionStart).toBe(0);
    expect(preview.selectionEnd).toBe(text.length);
    expect(screen.queryByText('Markdown copied.')).toBeNull();
  });

  it.each(['wrong snapshot', 'HTML', 'missing', 'offline'])('keeps the review and retries on %s', async (problem) => {
    let first = true;
    open(() => {
      if (!first) return reply();
      first = false;
      if (problem === 'wrong snapshot') return reply('/api/verifications/' + reportId + '/markdown');
      if (problem === 'missing') return Response.json({ message: 'Not found' }, { status: 404 });
      if (problem === 'offline') throw new TypeError('offline');
      return new Response('<html>no export</html>', { headers: { 'Content-Type': 'text/html', 'Content-Location': path } });
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Export Markdown' }));
    await screen.findByRole('alert');
    expect(screen.getByText('Regression detected')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Copy Markdown' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry export' }));
    expect((await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Markdown preview' })).value).toBe(text);
  });

  it('cancels an export on navigation and never displays it under another snapshot', async () => {
    let finish!: (reply: Response) => void;
    const pending = new Promise<Response>((resolve) => { finish = resolve; });
    const otherId = 'fedcba987654321098765433';
    setPath('/verifications/' + verificationId);
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const otherPath = '/api/verifications/' + otherId + '/markdown';
    const fetch = mockApi((url) => {
      if (url === path) return pending;
      if (url === otherPath) return new Response('Snapshot B', {
        headers: { 'Content-Type': 'text/markdown', 'Content-Location': otherPath },
      });
      return Response.json({ verification: { ...saved, id: url.split('/').at(-1) } });
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Export Markdown' }));
    await act(async () => {
      setPath('/verifications/' + otherId);
      window.dispatchEvent(new Event('hashchange'));
    });
    await screen.findByRole('button', { name: 'Export Markdown' });
    expect(fetch.mock.calls.find(([url]) => url === path)?.[1]?.signal?.aborted).toBe(true);
    expect(screen.queryByRole('textbox', { name: 'Markdown preview' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Export Markdown' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Copy Markdown' }));
    await screen.findByText('Markdown copied.');
    await act(async () => finish(reply()));
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Markdown preview' }).value).toBe('Snapshot B');
    fireEvent.click(screen.getByRole('button', { name: 'Copy Markdown' }));
    await screen.findByText('Markdown copied.');
    expect(writeText.mock.calls).toEqual([['Snapshot B'], ['Snapshot B']]);
  });

  it('wraps long project identifiers and preserves literal spacing in the review', async () => {
    // jsdom checks the applied styles. The width check runs in a real browser.
    const styles = document.createElement('style');
    styles.textContent = readFileSync(import.meta.dirname + '/styles.css', 'utf8');
    document.head.append(styles);
    try {
      const data = structuredClone(saved) as Verification;
      data.reportSnapshot.project = 'P'.repeat(98);
      data.original.evidence.scenarios = structuredClone(data.original.evidence.scenarios);
      data.original.evidence.scenarios[1].expected = 'two  spaces';
      setPath('/verifications/' + verificationId);
      mockApi(() => Response.json({ verification: data }));
      render(<App />);
      const title = await screen.findByRole('heading', { name: report.title });
      const expected = screen.getByText('"two  spaces"', { normalizer: (text) => text });
      expect(getComputedStyle(title.closest('.panel')!).overflowWrap).toBe('anywhere');
      expect(getComputedStyle(expected).whiteSpace).toBe('pre-wrap');
    } finally {
      styles.remove();
    }
  });

  it('keeps a planned expectation separate from a missing definition in the review table', async () => {
    setPath('/verifications/' + verificationId);
    const data = structuredClone(saved) as Verification;
    data.candidate.evidence.scenarios = data.candidate.evidence.scenarios.slice(0, 1);
    data.candidate.evidence.observations.pop();
    const row = data.comparison.rows[0];
    row.candidate = { scenarioId: 'S2', status: 'missing' };
    row.outcome = data.comparison.verdict = 'inconclusive';
    mockApi(() => Response.json({ verification: data }));
    render(<App />);
    const second = await screen.findByRole('row', { name: /S2 · Next midnight/ });
    const [original, candidate] = within(second).getAllByRole('cell');
    expect(original.textContent).toContain('ExpectedfalseActualfalse');
    expect(candidate.textContent).toContain('ExpectedNot recordedActualNot recordedPlanned expectedfalse');
  });
});

it('protects edits on departure, including hash navigation and reload, without prompting on clean forms', async () => {
  setPath('/new');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  mockApi(() => Response.json({ reports: [] }));
  render(<App />);
  const unload = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
  expect(unload()).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Add scenario' }));
  expect(unload()).toBe(false);
  fireEvent.click(screen.getByRole('link', { name: 'Reports' }));
  expect(confirm).toHaveBeenCalledOnce();
  expect(screen.getAllByLabelText('Scenario name')).toHaveLength(2);
  setPath('/');
  fireEvent(window, new Event('hashchange'));
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(window.location.hash).toBe('#/new');
  confirm.mockReturnValue(true);
  fireEvent.click(screen.getByRole('link', { name: 'Reports' }));
  await screen.findByText(/No reports yet/);
  expect(confirm).toHaveBeenCalledTimes(3);
  expect(unload()).toBe(true);
});

it('keeps the form and recheck flags through a failed refresh and a retry', async () => {
  setPath(`/reports/${reportId}`);
  let reads = 0;
  mockApi((path, init) => {
    if (path === '/api/demo/run') return Response.json(prepareDemoPreview(JSON.parse(String(init?.body))));
    if (++reads === 2) return new Response(null, { status: 503 });
    return Response.json({ report, verifications: [] });
  });
  render(<App />);
  await fillVerification();
  const revision = screen.getAllByLabelText<HTMLInputElement>('Revision')[1];
  fill(revision, 'retest');
  fireEvent.click(screen.getByRole('button', { name: 'Explore demo' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Back to workspace' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Refresh history' }));
  await vi.waitFor(() => expect(screen.queryByText(/History may be out of date/)).toBeNull());
  expect(reads).toBe(3);
  expect(screen.getAllByLabelText('Revision')[1]).toBe(revision);
  expect(revision.value).toBe('retest');
  expect(screen.getByRole('button', { name: 'Confirm result for S1' })).toBeTruthy();
});

it('retries a failed page without losing the first report and can find an older pending save', async () => {
  setPath('/');
  const older = { ...report, id: verificationId, title: 'Older report', pending: true };
  let attempts = 0;
  mockApi((path, init) => {
    if (init?.method === 'PUT') return new Response(null, { status: 204 });
    if (path === '/api/reports?cursor=page2' && ++attempts === 1) {
      return Response.json({ message: 'Try later' }, { status: 503 });
    }
    if (path === '/api/reports') return Response.json({ reports: [report], nextCursor: 'page2' });
    if (path === '/api/reports?pending=true' || path === '/api/reports?cursor=page2') {
      return Response.json({ reports: [older] });
    }
    throw new Error('Unexpected history URL');
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Load more reports' }));
  await screen.findByText('Try later');
  expect(screen.getByText(report.title)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Load more reports' }));
  await screen.findByText(older.title);
  expect(screen.getAllByText(report.title)).toHaveLength(1);
  expect(screen.queryByRole('button', { name: 'Load more reports' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Pending only' }));
  await screen.findByRole('button', { name: 'Show all' });
  expect(screen.queryByText(report.title)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Confirm save' }));
  await screen.findByText('Save confirmed');
  fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
  await screen.findByText(report.title);
});

it('preserves the edited form when paging verification history and cancels stale pages on refresh', async () => {
  setPath('/reports/' + reportId);
  let finish!: (value: Response) => void;
  let signal: AbortSignal | null | undefined;
  let reads = 0;
  const row = { id: verificationId, originalRevision: 'a', candidateRevision: 'b', createdAt: timestamp, verdict: 'verified' };
  mockApi((path, init) => {
    if (path === '/api/demo/run') return Response.json(prepareDemoPreview(JSON.parse(String(init?.body))));
    if (path.endsWith('?cursor=older')) {
      signal = init?.signal;
      return new Promise(resolve => { finish = resolve; });
    }
    return ++reads === 1 ? Response.json({ report, verifications: [row], nextCursor: 'older' })
      : Response.json({ report, verifications: [{ ...row, candidateRevision: 'fresh' }] });
  });
  render(<App />);
  await fillVerification();
  fireEvent.click(screen.getByRole('button', { name: 'Load more verifications' }));
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Load more verifications' }).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Explore demo' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Back to workspace' }));
  await screen.findByText('a → fresh');
  await act(async () => finish(Response.json({ report, verifications: [{ ...row, id: reportId, candidateRevision: 'stale' }] })));
  expect(signal?.aborted).toBe(true);
  expect(screen.queryByText('a → stale')).toBeNull();
  expect(screen.getByDisplayValue('after')).toBeTruthy();
});
