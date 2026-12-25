import { timingSafeEqual } from 'node:crypto';
import express from 'express';
import { reportBytes, verificationBytes } from './request-limits.js';
import { checkUniqueKeys, EvidenceValueError, reviveEvidenceValue } from './evidence-value.js';
import { databaseUnavailable, handleError } from './http-errors.js';
import { prepareDemoPreview } from './report-input.js';
import { createReportRouter } from './report-routes.js';
import { configSchema } from './config.js';
import { createDatabase } from './db.js';
import { createReportStore, type ReportStore } from './report-store.js';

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

// The hosted workspace is shared by trusted reviewers. The local entrypoint
// still binds createApp directly to loopback and needs no workspace password.
export function createHostedApp(env: NodeJS.ProcessEnv) {
  const app = express();
  app.disable('x-powered-by');
  const { MONGODB_URI, VERITY_PASSWORD } = env;
  if (!MONGODB_URI || !configSchema.safeParse({ MONGODB_URI }).success ||
      !VERITY_PASSWORD || !/^[!-~]{20,128}$/.test(VERITY_PASSWORD)) {
    return app.use((_req, res) => {
      res.set('Cache-Control', 'no-store').status(503).json({
        code: 'HOSTING_NOT_CONFIGURED', message: 'Check the server environment settings.',
      });
    });
  }

  const expected = Buffer.from('Basic ' + Buffer.from('verity:' + VERITY_PASSWORD).toString('base64'));
  app.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    const supplied = Buffer.from(req.get('Authorization') ?? '');
    if (supplied.length === expected.length && timingSafeEqual(supplied, expected)) return next();
    res.set('WWW-Authenticate', 'Basic realm="Verity"').status(401).json({
      code: 'AUTH_REQUIRED', message: 'Sign in to this Verity workspace.',
    });
  });

  // Reuse the lazy connection and indexes for the life of this function instance.
  const database = createDatabase(MONGODB_URI);
  return app.use(createApp(database, createReportStore(database.getDb)));
}

export default createHostedApp(process.env);
