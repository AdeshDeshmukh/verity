import { afterEach, describe, expect, it, vi } from 'vitest';
import { createReport, getReport, getVerification, listReports, type ManualReportInput } from './report-api';

const draft: ManualReportInput = {
  mode: 'manual', project: 'Sample', title: 'End date', observedProblem: 'Missing records',
  steps: ['Filter by date'], targetId: 'S1', prerequisites: '',
  scenarios: [{ id: 'S1', label: 'Noon', testReference: 'S1', assertionMode: 'exact', input: '12:00', expected: true }],
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('report request recovery', () => {
  it('times out a stalled read and allows a successful retry', async () => {
    const deadline = new AbortController();
    vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(deadline.signal);
    const fetch = vi.fn().mockImplementationOnce((_path, { signal }: RequestInit) =>
      new Promise((_resolve, reject) => signal?.addEventListener('abort', () => reject(signal.reason))))
      .mockResolvedValueOnce(Response.json({ reports: [] }));
    vi.stubGlobal('fetch', fetch);
    const first = listReports();
    deadline.abort(new DOMException('Elapsed', 'TimeoutError'));
    await expect(first).rejects.toThrow(/timed out/i);
    await expect(listReports()).resolves.toEqual({ reports: [] });
  });

  it('keeps a caller cancellation distinct from a timeout', async () => {
    const controller = new AbortController();
    vi.stubGlobal('fetch', (_path: string, { signal }: RequestInit) =>
      new Promise((_resolve, reject) => signal?.addEventListener('abort', () => reject(signal.reason))));
    const pending = getReport('123456789012345678901234', controller.signal);
    controller.abort();
    await expect(pending).rejects.toBe(controller.signal.reason);
  });

  it.each([
    ['lost connection', () => Promise.reject(new TypeError('Connection closed'))],
    ['unreadable response', () => new Response('broken', { status: 201 })],
    ['missing report', () => Response.json({}, { status: 201 })],
    ['invalid ID', () => Response.json({ report: { id: 'invalid' } }, { status: 201 })],
  ] as const)('requires reconciliation after %s without repeating the save', async (_name, respond) => {
    const fetch = vi.fn(respond);
    vi.stubGlobal('fetch', fetch);
    await expect(createReport(draft)).rejects.toThrow(/Save outcome unknown/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

it('refuses a response for another saved record, even on HTTP 200', async () => {
  const id = '123456789012345678901234';
  const wrong = '123456789012345678901235';
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(Response.json({ report: { ...draft, id: wrong }, verifications: [] }))
    .mockResolvedValueOnce(Response.json({ verification: { id: wrong, reportId: id, reportSnapshot: { id } } })));
  const { signal } = new AbortController();
  await expect(getReport(id, signal)).rejects.toThrow(/requested report/);
  await expect(getVerification(id, signal)).rejects.toThrow(/requested verification/);
});
