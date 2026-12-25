import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import type { Report } from './report-api';

const reportId = '123456789012345678901234';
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

function matchingReply(options: RequestInit) {
  const body = JSON.parse(String(options.body));
  return Response.json({ report: { ...report, ...body } }, {
    status: 201, headers: { Location: '/api/reports/' + report.id },
  });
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
  it('opens a saved report and shows the target and typed expectations', async () => {
    setPath('/');
    mockApi(path => path === '/api/reports'
      ? Response.json({ reports: [report] })
      : Response.json({ report, verifications: [] }));
    render(<App />);
    fireEvent.click(await screen.findByRole('link', { name: report.title }));
    await screen.findByRole('heading', { name: 'S1 · Afternoon record · Target' });
    expect(screen.getByText('true')).toBeTruthy();
    expect(screen.getByText('false')).toBeTruthy();
    expect(screen.getByText('"15:00"')).toBeTruthy();
  });

  it('selects the remaining scenario when the target is removed', () => {
    setPath('/new');
    mockApi(() => Response.json({}));
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Add scenario' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove S1' }));
    expect(screen.getByLabelText<HTMLSelectElement>('Target scenario').value).toBe('S2');
    expect(screen.queryByRole('button', { name: 'Remove S2' })).toBeNull();
  });

  it('ignores late confirmation success after leaving the report form', async () => {
    setPath('/new');
    let finish!: (response: Response) => void;
    const held = new Promise<Response>((resolve) => { finish = resolve; });
    const fetch = mockApi((_path, init) => {
      if (init?.method === 'POST') return matchingReply(init);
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
    deadline.abort(new DOMException('Elapsed', 'TimeoutError'));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Save outcome unknown');
    const link = within(alert).getByRole('link');
    expect(link.getAttribute('href')).toBe('#/');
    expect(link.getAttribute('target')).toBe('_blank');
    expect((screen.getByLabelText('Report title') as HTMLInputElement).value).toBe(report.title);
    expect((screen.getByRole('button', { name: 'Create report' }) as HTMLButtonElement).disabled).toBe(false);
    expect(fetch.mock.calls.filter(([, init]) => init.method === 'POST')).toHaveLength(1);
  });

  it('cancels the client wait when leaving a pending save and ignores a late acknowledgement', async () => {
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
    await act(async () => { finish(matchingReply(post![1])); });
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false);
    expect(window.location.hash).toBe('#/');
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
      if (++attempts === 1) return Response.json({ message: 'The JSON body exceeds 256 KB.' }, { status: 413 });
      return matchingReply(init);
    });
    render(<App />);
    fillReport();
    const input = screen.getByLabelText<HTMLTextAreaElement>('Input', { exact: true });
    const submit = screen.getByRole('button', { name: 'Create report' });
    const tooLarge = 'a'.repeat(256 * 1024 + 1);
    fill(input, tooLarge);
    fireEvent.click(submit);
    expect((await screen.findByRole('alert')).textContent).toContain('256 KB');
    expect(input.value).toBe(tooLarge);
    expect(attempts).toBe(1);
    fill(input, '15:00');
    fireEvent.click(submit);
    await screen.findByRole('heading', { name: 'Saved verifications' });
    expect(attempts).toBe(2);
  });

});
