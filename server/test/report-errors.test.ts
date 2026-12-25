import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { DatabaseUnavailableError } from '../src/db.js';
import { createReportStore } from '../src/report-store.js';

it('rejects malformed JSON before opening the report store', async () => {
  const getDb = vi.fn(async () => { throw new Error('unexpected database lookup'); });
  const api = request(createApp({ ping: async () => undefined }, createReportStore(getDb)));
  const response = await api.post('/api/reports').type('json').send('{"mode":').expect(400);
  expect(response.body.code).toBe('INVALID_JSON');
  expect(getDb).not.toHaveBeenCalled();
});

it('distinguishes an unavailable database from an unexpected failure and recovers on retry', async () => {
  const store = createReportStore(async () => { throw new Error('unexpected database lookup'); });
  vi.spyOn(store, 'listReports')
    .mockRejectedValueOnce(new DatabaseUnavailableError('connection details'))
    .mockRejectedValueOnce(new Error('internal details'))
    .mockResolvedValueOnce([]);
  const api = request(createApp({ ping: async () => undefined }, store));
  const offline = await api.get('/api/reports').expect(503);
  expect(offline.body.code).toBe('DATABASE_UNAVAILABLE');
  expect(offline.text).not.toContain('connection details');
  const failure = await api.get('/api/reports').expect(500);
  expect(failure.body.code).toBe('INTERNAL_ERROR');
  expect(failure.text).not.toContain('internal details');
  await api.get('/api/reports').expect(200, { reports: [] });
});
