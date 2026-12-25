import express from 'express';
import { databaseUnavailable } from './http-errors.js';

export function createApp(database: { ping(): Promise<void> }) {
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

  app.use((_request, response) => {
    response.status(404).json({ code: 'NOT_FOUND', message: 'This route does not exist.' });
  });

  return app;
}
