import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

const api = request(createApp({ ping: async () => { throw new Error('offline'); } }));
const path = '/api/demo/run';
const endDate = '2026-09-30';

describe('computed preview without a database', () => {
  it.each([
    [endDate, 'incomplete', 4, 4, 'regression-detected', 'resolved', 'regression'],
    [endDate, 'correct', 4, 5, 'verified', 'resolved', 'preserved'],
    ['2026-10-01', 'incomplete', 5, 5, 'original-bug-unconfirmed', 'preserved', 'preserved'],
    ['2026-10-01', 'correct', 5, 5, 'original-bug-unconfirmed', 'preserved', 'preserved'],
  ])('computes %s with the %s fix', async (date, variant, before, after, verdict, s4, s5) => {
    const demo = { endDate: date, candidateVariant: variant };
    const { body } = await api.post(path).send(demo).expect(200);
    expect(body).toMatchObject({
      demo, source: 'computed-demo', plan: { targetId: 'S4' },
      original: { revision: 'demo:original' }, candidate: { revision: `demo:${variant}` },
      comparison: { verdict, totals: { original: { passed: before }, candidate: { passed: after } } },
    });
    expect(body.plan.scenarios).toHaveLength(5);
    expect(body.comparison.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ scenarioId: 'S4', outcome: s4 }),
      expect.objectContaining({ scenarioId: 'S5', outcome: s5 }),
    ]));
    expect(body).not.toHaveProperty('id');
    expect(body).not.toHaveProperty('reportId');
  });

  it('rejects impossible dates, missing parameters and client overrides', async () => {
    const valid = { endDate, candidateVariant: 'correct' };
    for (const input of [
      { endDate }, { ...valid, endDate: '2026-09-31' }, { ...valid, candidateVariant: 'original' },
      { ...valid, original: {} }, { ...valid, verdict: 'verified' }, { ...valid, source: 'manual' },
    ]) {
      const { body } = await api.post(path).send(input).expect(400);
      expect(body.code).toBe('INVALID_INPUT');
    }
  });
});
