import { Router } from 'express';
import { mongo } from 'mongoose';
import { ComparisonInputError } from './compare.js';
import { parseVerification, prepareReport, prepareVerification } from './report-input.js';
import type { ReportStore } from './report-store.js';

export class RecordNotFoundError extends Error {
  override name = 'RecordNotFoundError';
}

function parseId(id: string | string[]) {
  if (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id)) throw new ComparisonInputError('Expected a 24-character MongoDB ID.');
  return new mongo.ObjectId(id);
}

export function createReportRouter(store: ReportStore) {
  const router = Router();

  router.post('/reports', async (request, response) => {
    const input = prepareReport(request.body);
    const report = await store.createReport(input);
    response.location(`/api/reports/${report.id}`).status(201).json({ report });
  });

  router.get('/reports', async (_request, response) => {
    response.json({ reports: await store.listReports() });
  });

  router.get('/reports/:id', async (request, response) => {
    const id = parseId(request.params.id);
    const report = await store.findReport(id);
    if (!report) throw new RecordNotFoundError('Report not found.');
    response.json({ report, verifications: await store.listVerifications(id) });
  });

  router.post('/reports/:id/verifications', async (request, response) => {
    const id = parseId(request.params.id);
    const payload = parseVerification(request.body);
    const report = await store.findReport(id);
    if (!report) throw new RecordNotFoundError('Report not found.');
    const verification = await store.createVerification(report, prepareVerification(report, payload));
    response.location(`/api/verifications/${verification.id}`).status(201).json({ verification });
  });

  router.get('/verifications/:id', async (request, response) => {
    const verification = await store.findVerification(parseId(request.params.id));
    if (!verification) throw new RecordNotFoundError('Verification not found.');
    response.json({ verification });
  });

  return router;
}
