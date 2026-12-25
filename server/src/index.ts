import express from 'express';
import { configSchema } from './config.js';

const result = configSchema.safeParse(process.env);
if (!result.success) {
  const fields = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
  console.error(`Check the server configuration for ${fields}.`);
  process.exit(1);
}

const { PORT } = result.data;
const app = express();
app.disable('x-powered-by');

app.use((_request, response) => {
  response.status(404).json({ code: 'NOT_FOUND', message: 'This route does not exist.' });
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`Verity API listening at http://127.0.0.1:${PORT}`);
});
