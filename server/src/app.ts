import express from 'express';
import { reportBytes, verificationBytes } from './request-limits.js';
import { checkUniqueKeys, EvidenceValueError, reviveEvidenceValue } from './evidence-value.js';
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

  const json = (limit: number) => express.json({
    limit, reviver: reviveEvidenceValue,
    verify(_request, _response, buffer, encoding) {
      try {
        checkUniqueKeys(new TextDecoder(encoding).decode(buffer));
      } catch (error) {
        if (error instanceof EvidenceValueError) throw error;
        if (!(error instanceof SyntaxError)) throw new EvidenceValueError('Use UTF-8 JSON.');
        // Let the JSON parser return the normal syntax error for malformed keys.
      }
    },
  });
  app.post('/api/reports/:id/verifications', json(verificationBytes));
  app.use('/api', json(reportBytes));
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
