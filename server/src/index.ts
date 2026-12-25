import { createApp } from './app.js';
import { configSchema } from './config.js';
import { createDatabase } from './db.js';
import { createReportStore } from './report-store.js';

const result = configSchema.safeParse(process.env);
if (!result.success) {
  const fields = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
  console.error(`Check the server configuration for ${fields}.`);
  process.exit(1);
}

const { PORT, MONGODB_URI } = result.data;
const database = createDatabase(MONGODB_URI);
const server = createApp(database, createReportStore(database.getDb)).listen(PORT, '127.0.0.1', () => {
  console.log(`Verity API listening at http://127.0.0.1:${PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(() => {
      database.close().catch(() => { process.exitCode = 1; });
    });
  });
}
