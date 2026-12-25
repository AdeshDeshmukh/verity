import express from 'express';
import { reviveEvidenceValue } from './evidence-value.js';
import { databaseUnavailable, handleError } from './http-errors.js';
import { prepareDemoPreview } from './report-input.js';
import { createReportRouter } from './report-routes.js';
import type { ReportStore } from './report-store.js';

export function createApp(database: { ping(): Promise<void> }, store?: ReportStore) {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', async (_request, response) => {
    response.set('Cache-Control', 'no-store');
    try {
      await database.ping();
      response.json({ status: 'ok', database: 'ready' });
    } catch {
      response.status(503).json(databaseUnavailable);
    }
  });

  app.use('/api', express.json({ limit: '256kb', reviver: reviveEvidenceValue }));
  app.post('/api/demo/run', (request, response) => {
    response.json(prepareDemoPreview(request.body));
  });
  if (store) app.use('/api', createReportRouter(store));

  app.use((_request, response) => {
    response.status(404).json({ code: 'NOT_FOUND', message: 'This route does not exist.' });
  });
  app.use(handleError);

  return app;
}
