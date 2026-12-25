import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConnectionStatus } from './ConnectionStatus';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('workspace connection', () => {
  it('retries an unavailable database and reports recovery', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ code: 'DATABASE_UNAVAILABLE' }, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ status: 'ok', database: 'ready' }));
    vi.stubGlobal('fetch', fetch);
    render(<ConnectionStatus />);

    expect(await screen.findByText('Start MongoDB or check its connection, then retry.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry connection' }));
    expect(await screen.findByText('Your local workspace is ready.')).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenLastCalledWith('/api/health', expect.objectContaining({ cache: 'no-store' }));
  });

  it('shows an actionable message when the API cannot connect', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Network error')));
    render(<ConnectionStatus />);
    expect(await screen.findByText('Start the Verity API, then retry.')).toBeTruthy();
  });

  it('distinguishes a malformed response from an offline API', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response('not JSON'))
      .mockResolvedValueOnce(Response.json({ status: 'ok', database: 'ready' })));
    render(<ConnectionStatus />);
    await screen.findByText(/Unexpected health response/);
    expect(screen.queryByText(/Start the Verity API/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry connection' }));
    await screen.findByText('Your local workspace is ready.');
  });

  it('shows a timeout message and recovers on retry', async () => {
    const deadline = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(deadline.signal);
    const fetch = vi.fn()
      .mockImplementationOnce((_url: string, { signal }: RequestInit) => new Promise(
        (_resolve, reject) => signal?.addEventListener('abort', () => reject(signal.reason), { once: true }),
      ))
      .mockResolvedValueOnce(Response.json({ status: 'ok', database: 'ready' }));
    vi.stubGlobal('fetch', fetch);
    render(<ConnectionStatus />);

    expect(timeout).toHaveBeenCalledWith(5000);
    deadline.abort(new DOMException('Deadline elapsed', 'TimeoutError'));
    expect(await screen.findByText('The health check timed out. Retry the connection.')).toBeTruthy();
    expect(screen.queryByText('Start the Verity API, then retry.')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Retry connection' }));
    expect(await screen.findByText('Your local workspace is ready.')).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
