import type { ErrorRequestHandler } from 'express';
import { mongo } from 'mongoose';
import { ZodError } from 'zod';
import { ComparisonInputError } from './compare.js';
import { DatabaseUnavailableError } from './db.js';
import { EvidenceValueError } from './evidence-value.js';
import { RecordNotFoundError } from './report-routes.js';
import { IdempotencyConflict } from './report-store.js';

export const databaseUnavailable = {
  code: 'DATABASE_UNAVAILABLE',
  message: 'MongoDB is unavailable. Start it or check the connection, then retry.',
};

export const handleError: ErrorRequestHandler = (error: unknown, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  if (error instanceof ZodError) {
    response.status(400).json({
      code: 'INVALID_INPUT',
      message: 'Check the submitted fields.',
      fields: error.issues.map(({ path, message }) => ({ path: path.join('.'), message })),
    });
  } else if (error instanceof ComparisonInputError || error instanceof EvidenceValueError) {
    response.status(400).json({ code: 'INVALID_INPUT', message: error.message });
  } else if (error instanceof IdempotencyConflict) {
    response.status(409).json({ code: 'IDEMPOTENCY_CONFLICT', message: error.message });
  } else if (error instanceof RecordNotFoundError) {
    response.status(404).json({ code: 'NOT_FOUND', message: error.message });
  } else if (error instanceof DatabaseUnavailableError || error instanceof mongo.MongoNetworkError ||
    error instanceof mongo.MongoServerSelectionError || error instanceof mongo.MongoNotConnectedError) {
    response.status(503).json(databaseUnavailable);
  } else if (error instanceof SyntaxError && 'type' in error && error.type === 'entity.parse.failed') {
    response.status(400).json({ code: 'INVALID_JSON', message: 'Send a valid JSON request body.' });
  } else if (error && typeof error === 'object' && 'type' in error && error.type === 'entity.too.large') {
    response.status(413).json({ code: 'BODY_TOO_LARGE', message: 'The JSON body exceeds 256 KB.' });
  } else {
    response.status(500).json({ code: 'INTERNAL_ERROR', message: 'The request could not be completed.' });
  }
};
