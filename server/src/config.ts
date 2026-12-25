import { z } from 'zod';

const mongoUri = z.string().regex(/^mongodb(?:\+srv)?:\/\//);

export const configSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  MONGODB_URI: mongoUri.default('mongodb://127.0.0.1:27017/verity'),
});
