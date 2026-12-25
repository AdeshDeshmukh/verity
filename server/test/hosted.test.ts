import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createHostedApp } from '../src/app.js';

const password = randomUUID();
const uri = 'mongodb://127.0.0.1:27017/verity';
const demo = { endDate: '2026-09-30', candidateVariant: 'incomplete' };

describe('Vercel API', () => {
  it('fails closed without both settings and never includes their values in the error', async () => {
    for (const settings of [
      {}, { VERITY_PASSWORD: password }, { MONGODB_URI: uri },
      { MONGODB_URI: 'bad', VERITY_PASSWORD: password },
      { MONGODB_URI: uri, VERITY_PASSWORD: 'short' },
    ]) {
      const result = await request(createHostedApp(settings)).get('/api/reports').expect(503);
      expect(result.body.code).toBe('HOSTING_NOT_CONFIGURED');
      expect(result.text).not.toContain(password);
      expect(result.text).not.toContain(uri);
    }
  });

  const api = request(createHostedApp({ MONGODB_URI: uri, VERITY_PASSWORD: password }));
  it('requires workspace access before any reads, writes or parsing', async () => {
    await api.get('/api/reports').expect('WWW-Authenticate', /Basic/).expect(401);
    await api.get('/api/health').auth('verity', 'wrong').expect(401);
    await api.post('/api/reports').type('json').send('{').expect(401);
    await api.put('/api/verifications/example').expect(401);
    await api.get('/api/verifications/example/markdown').expect(401);
  });

  it('passes the full API path to Express and keeps responses private', async () => {
    const result = await api.post('/api/demo/run').auth('verity', password).send(demo)
      .expect('Cache-Control', /no-store/).expect(200);
    expect(result.body.comparison.verdict).toBe('regression-detected');
    await api.get('/api/unknown').auth('verity', password).expect(404);
  });
});
