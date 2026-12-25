import { randomUUID } from 'node:crypto';
import { mongo } from 'mongoose';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

  it.each(['reports', 'verifications'] as const)('pages %s without gaps across ties and a newer insert', async kind => {
    const db = await session.database.getDb();
    const { api } = session;
    const parent = await api.post(reportsPath).send(manualReport()).expect(201);
    const other = await api.post(reportsPath).send(manualReport()).expect(201);
    const reportId = new mongo.ObjectId(parent.body.report.id);
    const collection = db.collection(kind);
    const path = kind === 'reports' ? reportsPath : parent.headers.location;
    if (kind === 'reports') await collection.deleteMany({});
    else await api.post(other.headers.location + '/verifications').send(manualVerification()).expect(201);

    // Insert the older group last so ID order alone gives the wrong answer.
    const times = [new Date('2026-09-30'), new Date('2026-09-29')];
    const docs = Array.from({ length: 50 }, (_, index) => ({
      ...(kind === 'reports' ? manualReport() : {
        reportId, source: 'manual', original: { revision: 'before' }, candidate: { revision: 'after' },
        comparison: { verdict: 'verified' },
      }),
      createdAt: times[Number(index >= 30)],
      ...(index === 30 && { recoveryKey: 'pending-save' }),
    }));
    const { insertedIds } = await collection.insertMany(docs);
    const ids = Object.values(insertedIds).map(id => id.toHexString());
    const first = (await api.get(path).expect(200)).body;
    expect(first[kind]).toHaveLength(25);
    expect(first.nextCursor).toEqual(expect.any(String));
    const cursor = first.nextCursor;
    await collection.insertOne({ ...docs[0], _id: new mongo.ObjectId(), createdAt: new Date('2026-10-01') });
    const last = (await api.get(path).query({ cursor }).expect(200)).body;
    expect(last[kind]).toHaveLength(25);
    expect(last.nextCursor).toBeUndefined();
    expect([...first[kind], ...last[kind]].map(item => item.id))
      .toEqual([...ids.slice(0, 30).reverse(), ...ids.slice(30).reverse()]);
    expect(last[kind].at(-1)).toMatchObject({ id: ids[30], pending: true });
    const filtered = (await api.get(path).query({ pending: 'true' }).expect(200)).body;
    expect(filtered[kind]).toEqual([last[kind].at(-1)]);
    expect(JSON.stringify(filtered)).not.toContain('pending-save');
    await api.get(path).query({ pending: 'true', cursor }).expect(400);
    await api.get(other.headers.location).query({ cursor }).expect(400);
    await api.put('/api/' + kind + '/' + ids[30] + '/acknowledgement').expect(204);
    expect((await api.get(path).query({ pending: 'true' }).expect(200)).body[kind]).toEqual([]);
    const order = { createdAt: -1, _id: -1 };
    expect((await collection.indexes()).map(index => index.key)).toContainEqual(
      kind === 'reports' ? order : { reportId: 1, ...order },
    );
  });

  it('pages pending reports after acknowledgement and excludes permanent demo recovery keys', async () => {
    const { api } = session;
    const db = await session.database.getDb();
    const reports = db.collection('reports');
    const createdAt = new Date('2026-09-30');
    const { insertedIds } = await reports.insertMany(Array.from({ length: 26 }, () => ({
      ...manualReport(), createdAt, recoveryKey: randomUUID(),
    })));
    await api.post(reportsPath).set('Idempotency-Key', randomUUID()).set('Verity-Recovery', 'pending')
      .send({ mode: 'demo', endDate }).expect(201);
    const pending = { pending: 'true' };
    const first = (await api.get(reportsPath).query(pending).expect(200)).body;
    expect(first.reports).toHaveLength(25);
    expect(first.reports[0]).toMatchObject({ id: insertedIds[25].toHexString(), pending: true });
    const cursor = first.nextCursor;
    await api.put(reportsPath + '/' + first.reports[24].id + '/acknowledgement').expect(204);
    const last = (await api.get(reportsPath).query({ ...pending, cursor }).expect(200)).body;
    expect(last.reports).toEqual([expect.objectContaining({ id: insertedIds[0].toHexString(), pending: true })]);
    expect(last.nextCursor).toBeUndefined();
    await api.get(reportsPath).query({ cursor }).expect(400);
  });

  it('exports just one stored snapshot per read, unchanged after another save or a report edit', async () => {
    const created = await session.api.post(reportsPath).send({ mode: 'demo', endDate }).expect(201);
    const path = created.headers.location + '/verifications';
    const save = (candidateVariant: string) => session.api.post(path).send({ mode: 'demo', candidateVariant }).expect(201);
    const first = await save('incomplete');
    const url = first.headers.location + '/markdown';
    const store = createReportStore(session.database.getDb);
    const load = vi.spyOn(store, 'findVerification');
    const parent = vi.spyOn(store, 'findReport');
    const api = request(createApp(session.database, store));
    const initial = await api.get(url).expect(200).expect('Content-Type', /text\/markdown.*utf-8/i);
    expect(initial.headers['content-location']).toBe(url);
    expect(initial.headers['cache-control']).toBe('no-store');
    expect(load).toHaveBeenCalledOnce();
    expect(parent).not.toHaveBeenCalled();
    expect(initial.text).toContain('Computed demo · synthetic data');
    expect(initial.text).toContain('2026-09-30');
    expect(initial.text).toContain('4/5 → 4/5');
    expect(initial.text).toMatch(/S4.*Resolved/);
    expect(initial.text).toMatch(/S5.*Regression/);
    const second = await save('correct');
    const fixed = await api.get(second.headers.location + '/markdown').expect(200);
    expect(fixed.text).toContain('Verified for recorded scenarios');
    expect(fixed.text).toContain('4/5 → 5/5');
    const db = await session.database.getDb();
    await db.collection('reports').updateOne({}, { $set: { title: 'Later edit' } });
    expect((await api.get(url).expect(200)).text).toBe(initial.text);
    expect(parent).not.toHaveBeenCalled();
    expect(load).toHaveBeenCalledTimes(3);
    expect(await db.collection('verifications').countDocuments()).toBe(2);
    await api.get(first.headers.location).expect(200, first.body);
  });

  it('retains a changed S2 expectation, an S5 regression and escaped notes after saving another run', async () => {
    const plan = manualReport();
    plan.scenarios[1].expected = false;
    const created = await session.api.post(reportsPath).send(plan).expect(201);
    const path = created.headers.location + '/verifications';
    const evidence = manualVerification();
    const { original, candidate } = evidence;
    original.evidence.scenarios[1].expected = false;
    original.evidence.observations[1] = { scenarioId: 'S2', status: 'pass', actual: false };
    candidate.evidence = runDemo({ endDate, variant: 'incomplete' });
    candidate.evidence.scenarios[1].expected = null;
    candidate.evidence.observations[1] = { scenarioId: 'S2', status: 'pass', actual: null };
    const regression = candidate.evidence.observations[4];
    if (regression.status !== 'fail') throw new Error('Expected the incomplete fix to fail S5.');
    regression.failure.detail = 'Included | midnight\\nUTC\nCheck cutoff';
    const first = await session.api.post(path).send(evidence).expect(201);
    const url = first.headers.location + '/markdown';
    const exported = (await session.api.get(url).expect(200)).text;
    expect(first.body.verification.comparison).toMatchObject({
      verdict: 'needs-review', totals: { outcomes: { regression: 1 } },
      warnings: [expect.objectContaining({ scenarioId: 'S2', original: false, candidate: null })],
    });
    expect(exported).toContain('Manual evidence · contributor-reported');
    expect(exported).toMatch(/S2.*expected output changed.*false.*null/);
    expect(exported).toMatch(/S2.*Expected .false.*Expected .null.*Inconclusive/);
    expect(exported).toMatch(/S5.*Included.*Regression/);
    expect(exported).toContain('Included \\| midnight\\\\nUTC\\nCheck cutoff');
    candidate.evidence = runDemo({ endDate, variant: 'correct' });
    candidate.evidence.scenarios[1].expected = false;
    candidate.evidence.observations[1] = original.evidence.observations[1];
    const second = await session.api.post(path).send(evidence).expect(201);
    expect(second.body.verification.comparison.verdict).toBe('verified');
    expect(second.headers.location).not.toBe(first.headers.location);
    await session.api.get(first.headers.location).expect(200, first.body);
    expect((await session.api.get(url).expect(200)).text).toBe(exported);
  });

  it('exports contributor-reported evidence with warnings and missing definitions after reconnect', async () => {
    const created = await session.api.post(reportsPath).send(manualReport()).expect(201);
    const input = manualVerification();
    input.candidate.evidence.scenarios.shift();
    input.candidate.evidence.observations.shift();
    input.candidate.evidence.dataset = 'changed | dataset';
    const saved = await session.api.post(created.headers.location + '/verifications').send(input).expect(201);
    const url = saved.headers.location + '/markdown';
    const response = await session.api.get(url).expect(200);
    expect(response.text).toContain('Manual evidence · contributor-reported');
    expect(response.text).toContain('Needs review');
    expect(response.text).toContain('dataset changed');
    expect(response.text).toContain('Planned expected `true`');
    expect(response.text).toContain('https://example.org/issues/1');
    await session.database.close();
    session = connect(uri, dbName);
    expect((await session.api.get(url)).text).toBe(response.text);
  });

  it('distinguishes malformed export IDs and unknown snapshots without writing', async () => {
    await session.api.get('/api/verifications/bad/markdown').expect(400);
    await session.api.get('/api/verifications/123456789012345678901234/markdown').expect(404);
    const db = await session.database.getDb();
    expect(await db.collection('verifications').countDocuments()).toBe(0);
  });

  it('replays both committed writes across a lost reply and a fresh connection', async () => {
    const reportKey = randomUUID();
    const snapshotKey = randomUUID();
    const report = () => session.api.post(reportsPath).set('Idempotency-Key', reportKey)
      .send({ mode: 'demo', endDate }).expect(201);
    const created = await report();
    await session.database.close();
    session = connect(uri, dbName);
    const retry = await report();
    expect(retry.body).toEqual(created.body);
    expect(retry.headers.location).toBe(created.headers.location);
    const snapshot = () => session.api.post(`${retry.headers.location}/verifications`)
      .set('Idempotency-Key', snapshotKey).send({ mode: 'demo', candidateVariant: 'incomplete' }).expect(201);
    const saved = await snapshot();
    await session.database.close();
    session = connect(uri, dbName);
    const replay = await snapshot();
    expect(replay.body).toEqual(saved.body);
    expect(replay.headers.location).toBe(saved.headers.location);
    const read = await session.api.get(saved.headers.location).expect(200);
    expect(read.body).toEqual(saved.body);
    expect(JSON.stringify(read.body)).not.toContain(reportKey);
    expect(JSON.stringify(read.body)).not.toContain(snapshotKey);
    const db = await session.database.getDb();
    expect(await db.collection('reports').countDocuments()).toBe(1);
    expect(await db.collection('verifications').countDocuments()).toBe(1);
  });

  it('allows only one insert for concurrent retries and keeps intentional saves distinct', async () => {
    const key = randomUUID();
    const reports = await Promise.all(Array.from({ length: 6 }, () =>
      session.api.post(reportsPath).set('Idempotency-Key', key).send({ mode: 'demo', endDate }).expect(201)));
    expect(new Set(reports.map((response) => response.body.report.id)).size).toBe(1);
    const path = `${reports[0].headers.location}/verifications`;
    const save = (token: string) => session.api.post(path).set('Idempotency-Key', token)
      .send({ mode: 'demo', candidateVariant: 'correct' }).expect(201);
    const results = await Promise.all(Array.from({ length: 6 }, () => save(key)));
    expect(new Set(results.map((response) => response.body.verification.id)).size).toBe(1);
    const fresh = await save(randomUUID());
    expect(fresh.body.verification.id).not.toBe(results[0].body.verification.id);
    const db = await session.database.getDb();
    expect(await db.collection('reports').countDocuments()).toBe(1);
    expect(await db.collection('verifications').countDocuments()).toBe(2);
  });

  it('rejects changed dates and variants under one key and scopes snapshots to the parent report', async () => {
    const key = randomUUID();
    const create = (date: string) => session.api.post(reportsPath).set('Idempotency-Key', key)
      .send({ mode: 'demo', endDate: date });
    const first = await create(endDate).expect(201);
    await create('2026-10-01').expect(409);
    const second = await session.api.post(reportsPath).send({ mode: 'demo', endDate }).expect(201);
    const save = (path: string, candidateVariant: string) => session.api.post(`${path}/verifications`)
      .set('Idempotency-Key', key).send({ mode: 'demo', candidateVariant });
    const original = await save(first.headers.location, 'incomplete').expect(201);
    await save(first.headers.location, 'correct').expect(409);
    await save(first.headers.location, 'incomplete').expect(201, original.body);
    const other = await save(second.headers.location, 'correct').expect(201);
    expect(other.body.verification.reportId).toBe(second.body.report.id);
    const db = await session.database.getDb();
    expect(await db.collection('reports').countDocuments()).toBe(2);
    expect(await db.collection('verifications').countDocuments()).toBe(2);
  });

  it('deduplicates concurrent keyed manual writes and rejects changed inputs, even after reconnect', async () => {
    const key = randomUUID();
    const submit = (url: string, body: object) => session.api.post(url).set('Idempotency-Key', key).send(body);
    const reports = await Promise.all(Array.from({ length: 5 }, () => submit(reportsPath, manualReport()).expect(201)));
    expect(new Set(reports.map((r) => r.headers.location)).size).toBe(1);
    await submit(reportsPath, { ...manualReport(), title: 'Different' }).expect(409);
    const path = reports[0].headers.location + '/verifications';
    const saves = await Promise.all(Array.from({ length: 5 }, () => submit(path, manualVerification()).expect(201)));
    expect(new Set(saves.map((r) => r.headers.location)).size).toBe(1);
    await session.database.close();
    session = connect(uri, dbName);
    await submit(reportsPath, { ...manualReport(), prerequisites: '' }).expect(201, reports[0].body);
    await submit(path, manualVerification()).expect(201, saves[0].body);
    const changed = manualVerification();
    changed.candidate.evidence.dataset = 'other';
    await submit(path, changed).expect(409);
    await submit(path, { mode: 'demo', candidateVariant: 'correct' }).expect(400);
    const db = await session.database.getDb();
    expect(await db.collection('reports').countDocuments()).toBe(1);
    expect(await db.collection('verifications').countDocuments()).toBe(1);
  });

  it.each(['manual', 'demo'])('recovers %s writes without a browser key, preserves aliases and allows new intent', async (mode) => {
    const submit = (url: string, body: object, key: string = randomUUID()) => session.api.post(url)
      .set('Idempotency-Key', key).set('Verity-Recovery', 'pending').send(body);
    const input = mode === 'manual' ? manualReport() : { mode, endDate };
    const evidence = mode === 'manual' ? manualVerification() : { mode, candidateVariant: 'correct' };
    const created = await submit(reportsPath, input).expect(201);
    const url = created.headers.location;
    await session.database.close();
    session = connect(uri, dbName);
    const reportKey = randomUUID();
    await submit(reportsPath, input, reportKey).expect(201, created.body);
    if (mode === 'manual') {
      await session.api.put(url + '/acknowledgement').expect(204);
      const fresh = await submit(reportsPath, input).expect(201);
      expect(fresh.headers.location).not.toBe(url);
      await submit(reportsPath, input, reportKey).expect(201, created.body);
    }
    const path = url + '/verifications';
    const saved = await submit(path, evidence).expect(201);
    await session.database.close();
    session = connect(uri, dbName);
    const keys = Array.from({ length: 4 }, () => randomUUID());
    await Promise.all(keys.map((key) => submit(path, evidence, key).expect(201, saved.body)));
    const pending = await session.api.get(url).expect(200);
    expect(pending.body.verifications).toHaveLength(1);
    expect(pending.body.verifications[0].pending).toBe(true);
    expect(JSON.stringify(saved.body)).not.toMatch(/recoveryKey|idempotencyKey/);
    const acknowledgement = saved.headers.location + '/acknowledgement';
    await session.api.put(acknowledgement).expect(204);
    await session.api.put(acknowledgement).expect(204);
    await session.api.get(saved.headers.location).expect(200, saved.body);
    const next = await submit(path, evidence).expect(201);
    expect(next.headers.location).not.toBe(saved.headers.location);
    await submit(path, evidence, keys[0]).expect(201, saved.body);
    const other = mode === 'manual' ? { ...manualVerification(), candidate: { ...manualVerification().candidate, revision: 'edit' } }
      : { mode, candidateVariant: 'incomplete' };
    await submit(path, other, keys[0]).expect(409);
    await submit(path, other).expect(201);
    expect((await session.api.get(url)).body.verifications).toHaveLength(3);
  });

  it.each([
    ['reports', false], ['reports', true], ['verifications', false], ['verifications', true],
  ] as const)('binds a retry to the first %s save before confirmation (later copy %s)', async (kind, laterCopy) => {
    const reports = kind === 'reports';
    const path = reports ? reportsPath :
      (await session.api.post(reportsPath).send(manualReport()).expect(201)).headers.location + '/verifications';
    const input = reports ? manualReport() : manualVerification();
    const send = (api: typeof session.api, key = randomUUID()) => api.post(path)
      .set('Idempotency-Key', key).set('Verity-Recovery', 'pending').send(input);
    const first = await send(session.api).expect(201);
    const retryKey = randomUUID();
    const db = await session.database.getDb();

    // Hold only the retry's first database write reply (including duplicate errors).
    // The original API can acknowledge and start a new save in this interval.
    const collection = db.collection(kind);
    let intercepted = false;
    const delayed = new Proxy(collection, {
      get(target, prop) {
        const method = Reflect.get(target, prop);
        if (prop !== 'insertOne' && prop !== 'findOneAndUpdate') return method;
        return async (...args: unknown[]) => {
          try {
            return await method.apply(target, args);
          } finally {
            if (!intercepted) {
              intercepted = true;
              await session.api.put(first.headers.location + '/acknowledgement').expect(204);
              if (laterCopy) {
                const next = await send(session.api).expect(201);
                expect(next.headers.location).not.toBe(first.headers.location);
              }
            }
          }
        };
      },
    });
    const paused = new Proxy(db, {
      get(target, prop) {
        if (prop === 'collection') return (name: string) => name === kind ? delayed : target.collection(name);
        return Reflect.get(target, prop);
      },
    });
    const retryApi = request(createApp(session.database, createReportStore(async () => paused)));
    const recovered = await send(retryApi, retryKey);
    expect(intercepted).toBe(true);
    expect(recovered.status).toBe(201);
    expect(recovered.body).toEqual(first.body);
    await send(session.api, retryKey).expect(201, first.body);
    expect(await collection.countDocuments()).toBe(laterCopy ? 2 : 1);
  });

  it.each(['manual', 'demo'])('coalesces simultaneous first writes with independent keys for %s', async (mode) => {
    const send = (path: string, input: object) => Promise.all(Array.from({ length: 12 }, () =>
      session.api.post(path).set('Idempotency-Key', randomUUID()).set('Verity-Recovery', 'pending')
        .send(input).expect(201)));
    const reports = await send(reportsPath, mode === 'manual' ? manualReport() : { mode, endDate });
    expect(new Set(reports.map((r) => r.headers.location)).size).toBe(1);
    const results = await send(reports[0].headers.location + '/verifications',
      mode === 'manual' ? manualVerification() : { mode, candidateVariant: 'incomplete' });
    expect(new Set(results.map((r) => r.headers.location)).size).toBe(1);
    const db = await session.database.getDb();
    expect(await db.collection('reports').countDocuments()).toBe(1);
    expect(await db.collection('verifications').countDocuments()).toBe(1);
  });

  it('rejects recovery without a valid key, unsupported options and invalid acknowledgements', async () => {
    await session.api.post(reportsPath).set('Verity-Recovery', 'pending').send(manualReport()).expect(400);
    await session.api.post(reportsPath).set('Verity-Recovery', 'unknown')
      .set('Idempotency-Key', randomUUID()).send(manualReport()).expect(400);
    await session.api.put(reportsPath + '/bad/acknowledgement').expect(400);
    await session.api.put('/api/verifications/123456789012345678901234/acknowledgement').expect(404);
    expect((await session.api.get(reportsPath)).body.reports).toEqual([]);
  });

  it('replays legacy scalar keys and keeps a pending recovery scoped to the correct report', async () => {
    const db = await session.database.getDb();
    const oldKey = randomUUID();
    const first = await session.api.post(reportsPath).send({ mode: 'demo', endDate }).expect(201);
    await db.collection('reports').updateOne({}, { $set: { idempotencyKey: oldKey } });
    await session.api.post(reportsPath).set('Idempotency-Key', oldKey)
      .send({ mode: 'demo', endDate }).expect(201, first.body);
    const second = await session.api.post(reportsPath).send({ mode: 'demo', endDate }).expect(201);
    const submit = (path: string) => session.api.post(path + '/verifications')
      .set('Idempotency-Key', randomUUID()).set('Verity-Recovery', 'pending').send(manualVerification()).expect(201);
    const a = await submit(first.headers.location);
    const b = await submit(second.headers.location);
    expect(a.body.verification.id).not.toBe(b.body.verification.id);
    expect((await submit(first.headers.location)).body).toEqual(a.body);
    expect((await submit(second.headers.location)).body).toEqual(b.body);
    expect(await db.collection('verifications').countDocuments()).toBe(2);
  });

  it('matches reordered object fields but preserves typed values and array order during recovery', async () => {
    const submit = (input: unknown) => {
      const draft = manualReport();
      return session.api.post(reportsPath).set('Verity-Recovery', 'pending').set('Idempotency-Key', randomUUID())
        .send({ ...draft, scenarios: draft.scenarios.map((scenario) => ({ ...scenario, input })) }).expect(201);
    };
    const first = await submit({ a: [1, 2], b: true });
    expect((await submit({ b: true, a: [1, 2] })).body).toEqual(first.body);
    expect((await submit({ a: [2, 1], b: true })).body.report.id).not.toBe(first.body.report.id);
    expect((await submit({ a: [1, 2], b: 'true' })).body.report.id).not.toBe(first.body.report.id);
    expect((await session.api.get(reportsPath)).body.reports).toHaveLength(3);
  });

  it('rejects malformed keys before writes and leaves existing unkeyed records independent', async () => {
    const demo = { mode: 'demo', endDate };
    await session.api.post(reportsPath).set('Idempotency-Key', 'invalid').send(manualReport()).expect(400);
    await session.api.post(reportsPath).set('Idempotency-Key', 'bad key').send(demo).expect(400);
    const first = await session.api.post(reportsPath).send(demo).expect(201);
    await session.api.post(reportsPath).send(demo).expect(201);
    const path = `${first.headers.location}/verifications`;
    const input = { mode: 'demo', candidateVariant: 'incomplete' };
    await session.api.post(path).set('Idempotency-Key', 'invalid').send(manualVerification()).expect(400);
    await session.api.post(path).set('Idempotency-Key', 'bad key').send(input).expect(400);
    await session.api.post(path).send(input).expect(201);
    await session.api.post(path).send(input).expect(201);
    await session.api.post(reportsPath).set('Idempotency-Key', randomUUID()).send(demo).expect(201);
    await session.api.post(path).set('Idempotency-Key', randomUUID()).send(input).expect(201);
    const db = await session.database.getDb();
    expect(await db.collection('reports').countDocuments()).toBe(3);
    expect(await db.collection('verifications').countDocuments()).toBe(3);
  });

  it('keeps preview and reset read-only and reopens exactly the explicitly saved result', async () => {
    const db = await session.database.getDb();
    const counts = () => Promise.all(['reports', 'verifications'].map((name) => db.collection(name).countDocuments()));
    const preview = async (date: string, candidateVariant: string) =>
      (await session.api.post('/api/demo/run').send({ endDate: date, candidateVariant }).expect(200)).body;
    const first = await preview(endDate, 'incomplete');
    await preview('2026-10-01', 'correct');
    expect(await preview(endDate, 'incomplete')).toEqual(first);
    expect(await counts()).toEqual([0, 0]);
    const report = await session.api.post(reportsPath).send({ mode: 'demo', endDate }).expect(201);
    const list = await session.api.get(reportsPath).expect(200);
    expect(list.body.reports[0].title).toContain(endDate);
    for (const candidateVariant of ['incomplete', 'correct']) {
      const { plan, ...result } = await preview(endDate, candidateVariant);
      const saved = await session.api.post(`${report.headers.location}/verifications`)
        .send({ mode: 'demo', candidateVariant }).expect(201);
      const { body } = await session.api.get(saved.headers.location).expect(200);
      expect(body.verification).toMatchObject({ ...result, reportSnapshot: plan });
    }
    await preview('2026-10-01', 'incomplete');
    expect(await preview(endDate, 'incomplete')).toEqual(first);
    expect(await counts()).toEqual([1, 2]);
    expect((await session.api.get(report.headers.location)).body.report).toEqual(report.body.report);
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

  it('rejects duplicate names in report and nested observation JSON before writes', async () => {
    const raw = JSON.stringify(manualReport()).replace('"mode":', '"mode":"manual","mode":');
    await session.api.post(reportsPath).type('json').send(raw).expect(400);
    const db = await session.database.getDb();
    expect(await db.collection('reports').countDocuments()).toBe(0);
    const created = await session.api.post(reportsPath).send(manualReport()).expect(201);
    for (const name of ['actual', '\\u0061ctual']) {
      const body = JSON.stringify(manualVerification()).replace('"actual":true', `"actual":false,"${name}":true`);
      const response = await session.api.post(created.headers.location + '/verifications').type('json').send(body).expect(400);
      expect(response.body.message).toContain('Duplicate JSON key');
    }
    expect(await db.collection('verifications').countDocuments()).toBe(0);
  });

  it('accepts repeated large inputs and enforces both byte limits at their boundaries', async () => {
    const report = manualReport();
    const pair = manualVerification();
    for (const run of [report, pair.original.evidence, pair.candidate.evidence]) {
      run.scenarios[0].input = { timestamp: 'é'.repeat(66000), endDate };
    }
    const pad = (value: unknown, bytes: number) => {
      const body = JSON.stringify(value);
      return body + ' '.repeat(bytes - Buffer.byteLength(body));
    };
    const post = (path: string, body: string) => session.api.post(path).type('json').send(body);
    for (const delta of [-1, 0]) {
      const created = await post(reportsPath, pad(report, 262144 + delta)).expect(201);
      const path = created.headers.location + '/verifications';
      const saved = await post(path, pad(pair, 1048576 + delta)).expect(201);
      expect(saved.body.verification.comparison.verdict).toBe('verified');
      const rejected = await post(path, pad(pair, 1048577)).expect(413);
      expect(rejected.body.message).toContain('1024 KiB');
    }
    await post(reportsPath, pad(report, 262145)).expect(413);
    const db = await session.database.getDb();
    expect(await db.collection('reports').countDocuments()).toBe(2);
    expect(await db.collection('verifications').countDocuments()).toBe(2);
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
    await session.api.post(path).send({ data: 'A'.repeat(1024 * 1024) }).expect(413);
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
