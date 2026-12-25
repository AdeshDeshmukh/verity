import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db.js';
import { DEMO_END_DATE, demoPlan } from '../src/demo.js';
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
function connect(uri: string, dbName: string) {
  const database = createDatabase(uri, dbName);
  return { database, api: request(createApp(database, createReportStore(database.getDb))) };
}

describe('reports with MongoDB', () => {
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
    await session.api.get(path).expect(200, { report });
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

  it('distinguishes malformed and unknown report IDs', async () => {
    await session.api.get('/api/reports/bad-id').expect(400);
    await session.api.get('/api/reports/000000000000000000000000').expect(404);
  });
});
