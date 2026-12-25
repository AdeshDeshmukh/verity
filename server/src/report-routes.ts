import { Router, type Request } from 'express';
import { mongo } from 'mongoose';
import { z } from 'zod';
import { ComparisonInputError } from './compare.js';
import { historyPage, historyQuery } from './history.js';
import { formatMarkdown } from './markdown.js';
import { parseVerification, prepareReport, prepareVerification } from './report-input.js';
import type { ReportStore } from './report-store.js';

export class RecordNotFoundError extends Error {
  override name = 'RecordNotFoundError';
}

function parseId(id: string | string[]) {
  if (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id)) throw new ComparisonInputError('Expected a 24-character MongoDB ID.');
  return new mongo.ObjectId(id);
}

function saveOptions(request: Request) {
  const key = request.get('Idempotency-Key');
  const recovery = request.get('Verity-Recovery');
  if (key === undefined && recovery === undefined) return undefined;
  if (!key || !z.uuidv4().safeParse(key).success) {
    throw new ComparisonInputError('Idempotency-Key must be a UUID v4.');
  }
  if (recovery !== undefined && recovery !== 'pending') {
    throw new ComparisonInputError('Verity-Recovery must be pending.');
  }
  return { key: key.toLowerCase(), recover: recovery === 'pending' };
}

export function createReportRouter(store: ReportStore) {
  const router = Router();

  router.post('/reports', async (request, response) => {
    const input = prepareReport(request.body);
    const report = await store.createReport(input, saveOptions(request));
    response.location(`/api/reports/${report.id}`).status(201).json({ report });
  });

  router.get('/reports', async (request, response) => {
    const query = historyQuery(request.query);
    const { items, nextCursor } = historyPage(await store.listReports(query), query.scope);
    response.json({ reports: items, nextCursor });
  });

  router.get('/reports/:id', async (request, response) => {
    const id = parseId(request.params.id);
    const query = historyQuery(request.query, id.toHexString());
    const report = await store.findReport(id);
    if (!report) throw new RecordNotFoundError('Report not found.');
    const { items, nextCursor } = historyPage(await store.listVerifications(id, query), query.scope);
    response.json({ report, verifications: items, nextCursor });
  });

  router.post('/reports/:id/verifications', async (request, response) => {
    const id = parseId(request.params.id);
    const payload = parseVerification(request.body);
    const options = saveOptions(request);
    const report = await store.findReport(id);
    if (!report) throw new RecordNotFoundError('Report not found.');
    const verification = await store.createVerification(report, prepareVerification(report, payload), options);
    response.location(`/api/verifications/${verification.id}`).status(201).json({ verification });
  });

  router.get('/verifications/:id/markdown', async (request, response) => {
    const verification = await store.findVerification(parseId(request.params.id));
    if (!verification) throw new RecordNotFoundError('Verification not found.');
    response.set('Cache-Control', 'no-store')
      .set('Content-Location', '/api/verifications/' + verification.id + '/markdown')
      .type('text/markdown').send(formatMarkdown(verification));
  });

  router.get('/verifications/:id', async (request, response) => {
    const verification = await store.findVerification(parseId(request.params.id));
    if (!verification) throw new RecordNotFoundError('Verification not found.');
    response.json({ verification });
  });

  for (const kind of ['reports', 'verifications'] as const) {
    router.put('/' + kind + '/:id/acknowledgement', async (request, response) => {
      if (!await store.acknowledge(kind, parseId(request.params.id))) {
        throw new RecordNotFoundError('Save not found.');
      }
      response.sendStatus(204);
    });
  }

  return router;
}
