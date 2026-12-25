import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';

describe('GET /api/health', () => {
  it('reports readiness after checking the database', async () => {
    const ping = vi.fn(async () => undefined);
    const response = await request(createApp({ ping })).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toEqual({ status: 'ok', database: 'ready' });
    expect(ping).toHaveBeenCalledOnce();
  });

  it('returns a safe 503 and can recover on retry', async () => {
    const ping = vi.fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('internal database error'))
      .mockResolvedValueOnce(undefined);
    const app = createApp({ ping });
    const failure = await request(app).get('/api/health');

    expect(failure.status).toBe(503);
    expect(failure.headers['cache-control']).toBe('no-store');
    expect(failure.body).toEqual({ code: 'DATABASE_UNAVAILABLE', message: expect.any(String) });
    expect(failure.text).not.toContain('internal database error');
    await request(app).get('/api/health').expect(200);
  });

  it('provides the common error shape for an unknown route', async () => {
    const response = await request(createApp({ ping: async () => undefined })).get('/api/missing');
    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ code: 'NOT_FOUND', message: expect.any(String) });
  });
});
