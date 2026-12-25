import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db.js';
import { DEMO_END_DATE, demoPlan, runDemo } from '../src/demo.js';
import { createReportStore } from '../src/report-store.js';

const reportsPath = '/api/reports';
const endDate = DEMO_END_DATE;
const manualReport = () => ({
  mode: 'manual',
  project: 'Verification test',
  title: 'Check the selected end date',
  issueUrl: 'https://example.org/issues/1',
  observedProblem: 'The date filter skips afternoon records.',
  steps: ['Call the date filter with a fixed end date.'],
  ...demoPlan(endDate),
});
const manualVerification = () => ({
  mode: 'manual',
  original: { revision: 'before', evidence: runDemo({ endDate, variant: 'original' }) },
  candidate: { revision: 'after', evidence: runDemo({ endDate, variant: 'correct' }) },
});

function connect(uri: string, dbName: string) {
  const database = createDatabase(uri, dbName);
  return { database, api: request(createApp(database, createReportStore(database.getDb))) };
}

describe('reports and saved snapshots with MongoDB', () => {
  let uri: string;
  let dbName: string;
  let session: ReturnType<typeof connect>;

  beforeEach(() => {
    const testUri = process.env.MONGODB_TEST_URI;
    if (!testUri) throw new Error('Set MONGODB_TEST_URI to a dedicated test database.');
    uri = testUri;
    dbName = `verity_it_${randomUUID().replaceAll('-', '')}`;
    session = connect(uri, dbName);
  });

  afterEach(async () => {
    if (!session) return;
    try {
      await (await session.database.getDb()).dropDatabase();
    } finally {
      await session.database.close();
    }
  });

  it('creates a manual report, lists it, and returns the same report on read', async () => {
    await session.api.get(reportsPath).expect(200, { reports: [] });
    const created = await session.api.post(reportsPath).send(manualReport()).expect(201);
    const path = created.headers.location;
    const { report } = created.body;
    expect(report).toMatchObject({ ...manualReport(), prerequisites: '' });
    expect(path).toBe(`${reportsPath}/${report.id}`);

    const list = await session.api.get(reportsPath).expect(200);
    expect(list.body.reports).toEqual([
      { id: report.id, mode: 'manual', project: report.project, title: report.title, createdAt: report.createdAt },
    ]);
    await session.api.get(path).expect(200, { report, verifications: [] });
  });

  it('saves two computed revisions and reopens both after recreating the API and DB connection', async () => {
    const created = await session.api.post(reportsPath).send({ mode: 'demo', endDate }).expect(201);
    const reportPath = created.headers.location;
    const incompatible = await session.api.post(`${reportPath}/verifications`)
      .send({ mode: 'demo', candidateVariant: 'incomplete' }).expect(201);
    const fixed = await session.api.post(`${reportPath}/verifications`)
      .send({ mode: 'demo', candidateVariant: 'correct' }).expect(201);
    const { verification: first } = incompatible.body;
    const { verification: second } = fixed.body;
    expect(first.id).not.toBe(second.id);
    expect(first).toMatchObject({
      source: 'computed-demo', demo: { endDate, candidateVariant: 'incomplete' },
      reportId: created.body.report.id, reportSnapshot: created.body.report,
      original: { revision: 'demo:original' }, candidate: { revision: 'demo:incomplete' },
      comparison: { verdict: 'regression-detected', totals: { outcomes: { regression: 1 } } },
    });
    expect(second).toMatchObject({
      candidate: { revision: 'demo:correct' }, comparison: { verdict: 'verified' },
    });
    await session.api.get(incompatible.headers.location).expect(200, { verification: first });

    await session.database.close();
    session = connect(uri, dbName);
    await session.api.get(incompatible.headers.location).expect(200, { verification: first });
    await session.api.get(fixed.headers.location).expect(200, { verification: second });
    const reopened = await session.api.get(reportPath).expect(200);
    expect(reopened.body.report).toEqual(created.body.report);
    expect(reopened.body.verifications).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: first.id, verdict: 'regression-detected' }),
      expect.objectContaining({ id: second.id, verdict: 'verified' }),
    ]));
    expect(reopened.body.verifications).toHaveLength(2);
  });

  it('keeps an omitted required scenario and derives the manual label even on a demo report', async () => {
    const created = await session.api.post(reportsPath).send({ mode: 'demo', endDate }).expect(201);
    const payload = manualVerification();
    for (const run of [payload.original, payload.candidate]) {
      run.evidence.scenarios = run.evidence.scenarios.filter(({ id }) => id !== 'S5');
      run.evidence.observations = run.evidence.observations.filter(({ scenarioId }) => scenarioId !== 'S5');
    }
    const response = await session.api.post(`${created.headers.location}/verifications`).send(payload).expect(201);
    const { verification } = response.body;
    expect(verification.source).toBe('manual');
    expect(verification.demo).toBeUndefined();
    expect(verification.comparison.verdict).toBe('inconclusive');
    expect(verification.comparison.rows).toContainEqual(expect.objectContaining({
      scenarioId: 'S5',
      original: { scenarioId: 'S5', status: 'missing' },
      candidate: { scenarioId: 'S5', status: 'missing' },
    }));
  });

  it('rejects reserved BSON keys before report and verification writes, including nested arrays', async () => {
    const db = await session.database.getDb();
    const input = manualReport();
    const value = { _bsontype: 'sample' };
    const rejected = await session.api.post(reportsPath).send({
      ...input, scenarios: input.scenarios.map((scenario) => ({ ...scenario, input: value })),
    }).expect(400);
    expect(rejected.body.code).toBe('INVALID_INPUT');
    expect(rejected.text).toContain('_bsontype');
    expect(await db.collection('reports').countDocuments()).toBe(0);
    const created = await session.api.post(reportsPath).send(input).expect(201);
    const url = created.headers.location + '/verifications';
    for (const actual of [value, { nested: [value] }, { _bsontype: null }]) {
      const body = manualVerification();
      Object.assign(body.original.evidence.observations[3], { actual });
      const response = await session.api.post(url).send(body).expect(400);
      expect(response.text).toContain('_bsontype');
    }
    expect(await db.collection('verifications').countDocuments()).toBe(0);
    const text = manualVerification();
    Object.assign(text.original.evidence.observations[3], { actual: '_bsontype' });
    await session.api.post(url).send(text).expect(201);
  });

  it('rejects values that change during storage and ambiguous environment labels before insertion', async () => {
    const input = manualReport();
    const submit = (value: unknown) => session.api.post(reportsPath).send({
      ...input, scenarios: input.scenarios.map((row) => ({ ...row, input: value })),
    });
    for (const value of [JSON.parse('{"__proto__":1}'), { 'a\0b': 1 }, '\ud800', { nested: ['\udc00'] },
      JSON.parse('['.repeat(70) + '1' + ']'.repeat(70))]) {
      await submit(value).expect(400);
    }
    const db = await session.database.getDb();
    expect(await db.collection('reports').countDocuments()).toBe(0);
    const sample = { '💡': ['a\0b', 'नमस्ते', false, null] };
    const created = await submit(sample).expect(201);
    expect((await session.api.get(created.headers.location)).body.report.scenarios[0].input).toEqual(sample);
    const payload = manualVerification();
    Object.assign(payload.original.evidence.environment, { ' timezone': 'UTC+1' });
    await session.api.post(created.headers.location + '/verifications').send(payload).expect(400);
    expect(await db.collection('verifications').countDocuments()).toBe(0);
  });

  it('rejects unsafe JSON numbers and oversized requests before any insert', async () => {
    const report = manualReport();
    const invalidNumbers = ['1e400', '9007199254740993', '1e-400', '-0', '1.0000000000000001', '0.10000000000000001'];
    for (const number of invalidNumbers) {
      const raw = JSON.stringify(report).replace('"expected":true', `"expected":{"nested":[${number}]}`);
      await session.api.post(reportsPath).type('json').send(raw).expect(400);
    }
    await session.api.post(reportsPath).send({ ...report, title: 'A'.repeat(256 * 1024) }).expect(413);
    const db = await session.database.getDb();
    expect(await db.collection('reports').countDocuments()).toBe(0);
    const created = await session.api.post(reportsPath).send(report).expect(201);
    const path = `${created.headers.location}/verifications`;
    for (const number of invalidNumbers) {
      const payload = JSON.stringify(manualVerification()).replace('"actual":true', `"actual":${number}`);
      await session.api.post(path).type('json').send(payload).expect(400);
    }
    await session.api.post(path).send({ data: 'A'.repeat(256 * 1024) }).expect(413);
    expect(await db.collection('reports').countDocuments()).toBe(1);
    expect(await db.collection('verifications').countDocuments()).toBe(0);
  });

  it('accepts equivalent decimal spellings and keeps quoted digits on the raw API path', async () => {
    const raw = JSON.stringify(manualReport()).replace('"expected":true', '"expected":[1.00,0.1,10e-2,-0.2,"-0","1e-400"]');
    const response = await session.api.post(reportsPath).type('json').send(raw).expect(201);
    const reopened = await session.api.get(response.headers.location).expect(200);
    expect(reopened.body.report.scenarios[0].expected).toEqual([1, 0.1, 0.1, -0.2, '-0', '1e-400']);
  });

  it('preserves literal strings, JSON values and missing evidence on reopen', async () => {
    const report = manualReport();
    const payload = manualVerification();
    const values = [true, 'true', null, 'null', '9007199254740993'];
    const scenarios = report.scenarios.map((row, index) => ({ ...row, expected: values[index] }));
    const created = await session.api.post(reportsPath).send({ ...report, scenarios }).expect(201);
    for (const { evidence } of [payload.original, payload.candidate]) {
      evidence.scenarios = scenarios;
      evidence.observations = scenarios.map(({ id, expected }) => ({ scenarioId: id, status: 'pass', actual: expected }));
    }
    payload.original.evidence.observations.pop();
    const result = await session.api.post(`${created.headers.location}/verifications`).send(payload).expect(201);
    const { body } = await session.api.get(result.headers.location).expect(200);
    expect(body.verification).toEqual(result.body.verification);
    expect(body.verification.candidate.evidence.observations).toEqual(payload.candidate.evidence.observations);
    expect(body.verification.comparison.rows[4].original).toEqual({ scenarioId: 'S5', status: 'missing' });
  });

  it('rejects invalid reports before writing anything', async () => {
    const report = manualReport();
    for (const payload of [
      { ...report, title: ' ' },
      { ...report, steps: [] },
      { ...report, steps: ['   '] },
      { ...report, targetId: undefined },
      { ...report, issueUrl: 'ftp://example.org/issue/1' },
      { ...report, targetId: 'S999' },
      { ...report, scenarios: [...report.scenarios, report.scenarios[0]] },
      { mode: 'demo', endDate: '2026-09-31' },
    ]) {
      const response = await session.api.post(reportsPath).send(payload).expect(400);
      expect(response.body.code).toBe('INVALID_INPUT');
    }
    await session.api.post(reportsPath).type('json').send('{').expect(400, {
      code: 'INVALID_JSON', message: 'Send a valid JSON request body.',
    });
    const db = await session.database.getDb();
    expect(await db.collection('reports').countDocuments()).toBe(0);
    expect(await db.collection('verifications').countDocuments()).toBe(0);
  });

  it('rejects forged sources, supplied verdicts, invalid scenario IDs and same-revision comparisons without writing', async () => {
    const demo = await session.api.post(reportsPath).send({ mode: 'demo', endDate }).expect(201);
    const manual = await session.api.post(reportsPath).send(manualReport()).expect(201);
    const payload = manualVerification();
    const unknownObservation = {
      ...payload.candidate.evidence.observations[0], scenarioId: 'unknown',
    };
    for (const input of [
      { ...payload, source: 'computed-demo' },
      { ...payload, verdict: 'verified' },
      { ...payload, candidate: { ...payload.candidate, revision: payload.original.revision } },
      { ...payload, candidate: { ...payload.candidate, evidence: {
        ...payload.candidate.evidence, observations: [unknownObservation],
      } } },
      { mode: 'demo', candidateVariant: 'correct', original: payload.original },
    ]) {
      await session.api.post(`${demo.headers.location}/verifications`).send(input).expect(400);
    }
    await session.api.post(`${manual.headers.location}/verifications`)
      .send({ mode: 'demo', candidateVariant: 'correct' }).expect(400);
    expect(await (await session.database.getDb()).collection('verifications').countDocuments()).toBe(0);
  });

  it('distinguishes malformed IDs from well-formed IDs that do not exist', async () => {
    for (const resource of ['reports', 'verifications']) {
      await session.api.get(`/api/${resource}/bad-id`).expect(400);
      await session.api.get(`/api/${resource}/000000000000000000000000`).expect(404);
    }
    await session.api.post(`${reportsPath}/000000000000000000000000/verifications`)
      .send(manualVerification()).expect(404);
  });
});
